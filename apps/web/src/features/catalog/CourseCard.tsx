import { formatPrice } from '@drienova/shared';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { Link } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { thumbUrl } from '../videos/queries';
import { courseStats, formatRunTime, type CourseCard as CourseCardData } from './queries';

/**
 * A course as a row: cover, title, summary and facts, then the price. Used on the landing page and the
 * course catalog, where rows read better than a card grid (and still work with one course).
 */
export function CourseRow({ course, headingLevel = 3, className = '' }: { course: CourseCardData; headingLevel?: 2 | 3; className?: string }) {
  const stats = courseStats(course.chapters);
  const run = formatRunTime(stats.seconds);
  const facts = [
    stats.lessons > 0 ? `${stats.lessons} ${stats.lessons === 1 ? 'lesson' : 'lessons'}` : 'Lessons not published yet',
    run,
    stats.previews > 0 ? `${stats.previews} free ${stats.previews === 1 ? 'preview' : 'previews'}` : null,
  ].filter(Boolean);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <li className={`border-b border-line ${className}`}>
      <Link to={`/courses/${course.slug}`} className="group grid items-center gap-5 py-7 sm:grid-cols-[15rem_minmax(0,1fr)_auto] sm:gap-10">
        <div className="relative aspect-[16/9] overflow-hidden rounded-md border border-line">
          <CourseCover slug={course.slug} src={thumbUrl(course.thumbnail_path)} className="hover-zoom" />
          {stats.previews > 0 && (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
              <PlayCircle aria-hidden className="size-3.5" /> Preview
            </span>
          )}
        </div>
        <div className="min-w-0">
          <Heading className="font-display text-2xl font-semibold break-words sm:text-3xl">{course.title}</Heading>
          {course.summary && <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-muted">{course.summary}</p>}
          <p className="mt-2 text-[13px] text-muted">{facts.join(' · ')}</p>
        </div>
        <p className="flex items-center gap-3 text-lg font-semibold tabular">
          {formatPrice(course.price_minor)}
          <ArrowRight aria-hidden className="size-4 text-muted transition-[color,translate] duration-200 group-hover:translate-x-1 group-hover:text-ink" />
        </p>
      </Link>
    </li>
  );
}

/** The compact row of the member app: small cover, title and facts, price on the right. */
export function CourseLineRow({ course, headingLevel = 2 }: { course: CourseCardData; headingLevel?: 2 | 3 }) {
  const stats = courseStats(course.chapters);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <li>
      <Link to={`/courses/${course.slug}`} className="group grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-3.5 rounded-lg py-3 outline-offset-4 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:gap-5">
        <span className="block aspect-video overflow-hidden rounded-lg border border-line"><CourseCover slug={course.slug} src={thumbUrl(course.thumbnail_path)} className="hover-zoom" /></span>
        <span className="min-w-0">
          <Heading className="line-clamp-2 text-base leading-snug font-semibold tracking-normal wrap-anywhere group-hover:underline sm:text-[17px]">{course.title}</Heading>
          <span className="mt-0.5 block text-sm text-muted">{stats.lessons > 0 ? [`${stats.lessons} ${stats.lessons === 1 ? 'lesson' : 'lessons'}`, formatRunTime(stats.seconds)].filter(Boolean).join(', ') : 'Lessons not published yet'}</span>
          {stats.previews > 0 && <span className="block text-sm text-muted">Free preview</span>}
        </span>
        <span className="font-semibold tabular">{formatPrice(course.price_minor)}</span>
      </Link>
    </li>
  );
}
