import { NavLink } from 'react-router-dom';
import { cn } from '@utils/cn.js';
import { LayoutGrid, UploadCloud, Mic, Search } from 'lucide-react';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
  { to: '/upload', label: 'Upload', icon: UploadCloud },
  { to: '/live', label: 'Live Capture', icon: Mic },
  { to: '/transcripts', label: 'Search', icon: Search },
];

const Sidebar = () => {
  return (
    <aside className="hidden w-64 flex-col border-r bg-card/70 p-6 text-sm lg:flex">
      <div className="mb-10">
        <h1 className="text-2xl font-semibold tracking-tight">EchoMeet</h1>
        <p className="mt-1 text-xs text-muted-foreground">AI meeting companion</p>
      </div>
      <nav className="flex flex-1 flex-col gap-2">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )
            }
          >
            <Icon className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
};

export default Sidebar;
