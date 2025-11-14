import Database from 'better-sqlite3';
import path from 'node:path';
import { app } from 'electron';
import { CREATE_MEETINGS_TABLE, INSERT_MEETING, SELECT_MEETING, SELECT_MEETINGS, DELETE_MEETING } from './schema.js';
import { ensureDirSync } from '../shared/fs.js';

let database;
let insertMeetingStmt;
let selectMeetingStmt;
let selectMeetingsStmt;
let deleteMeetingStmt;

const resolveBaseDir = () => {
  if (app?.isReady?.()) {
    return app.getPath('userData');
  }
  try {
    return app?.getPath ? app.getPath('userData') : process.cwd();
  } catch {
    return path.join(process.cwd(), '.echomeet');
  }
};

const ensureDatabase = () => {
  if (database) return database;
  const dbDir = path.join(resolveBaseDir(), 'data');
  ensureDirSync(dbDir);
  database = new Database(path.join(dbDir, 'echomeet.sqlite'));
  database.prepare(CREATE_MEETINGS_TABLE).run();
  const columns = database.pragma('table_info(meetings)');
  const columnNames = columns.map((column) => column.name);
  if (!columnNames.includes('decisions')) {
    database.prepare('ALTER TABLE meetings ADD COLUMN decisions TEXT').run();
  }
  insertMeetingStmt = database.prepare(INSERT_MEETING);
  selectMeetingStmt = database.prepare(SELECT_MEETING);
  selectMeetingsStmt = database.prepare(SELECT_MEETINGS);
  deleteMeetingStmt = database.prepare(DELETE_MEETING);
  return database;
};

export const db = {
  saveMeeting: (meeting) => {
    ensureDatabase();
    insertMeetingStmt.run({
      ...meeting,
      metadata: JSON.stringify(meeting.metadata ?? {}),
    });
    return meeting.id;
  },
  getMeeting: (id) => {
    ensureDatabase();
    const row = selectMeetingStmt.get(id);
    if (!row) return null;
    return {
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : {},
    };
  },
  listMeetings: () => {
    ensureDatabase();
    return selectMeetingsStmt.all().map((row) => ({
      ...row,
      metadata: undefined,
    }));
  },
  deleteMeeting: (id) => {
    ensureDatabase();
    deleteMeetingStmt.run(id);
    return true;
  },
};
