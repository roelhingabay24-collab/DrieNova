import { NavLink } from 'react-router';

/** The two halves of Courses. `chosen` keeps My courses open for someone who has none yet and asked for it. */
export function CourseTabs() {
  return (
    <nav aria-label="Course lists" className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-line p-1 text-[15px] sm:w-80">
      {[['/learn', 'My courses'], ['/courses', 'All courses']].map(([to, label]) => (
        <NavLink key={to} to={to!} end state={{ chosen: true }}
          className="grid min-h-10 place-items-center rounded-md text-muted hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:font-semibold aria-[current=page]:text-ink pointer-coarse:min-h-11">{label}</NavLink>
      ))}
    </nav>
  );
}
