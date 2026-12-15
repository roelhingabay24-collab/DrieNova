import type { CommunityPost } from '@drienova/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';
import { CommentThread, POST_COLUMNS, PostContent, useStaffIds, withAuthors } from './parts';

const PAGE = 10;

/**
 * Feed order: pinned posts first (latest pin on top), then published posts newest first.
 * Pinned posts are fetched apart so paging the rest stays simple; comments never affect the order.
 */
function useFeed() {
  const { userId } = useAuth();
  const enabled = isConfigured && Boolean(userId);
  const pinned = useQuery({
    queryKey: ['community', 'pinned', userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await db().from('community_posts').select(POST_COLUMNS)
        .not('pinned_at', 'is', null).not('published_at', 'is', null).order('pinned_at', { ascending: false }).limit(10);
      if (error) throw error;
      return withAuthors((data as unknown as CommunityPost[]).filter((p) => p.pinned_at));
    },
  });
  const rest = useInfiniteQuery({
    queryKey: ['community', 'feed', userId],
    enabled,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      let q = db().from('community_posts').select(POST_COLUMNS)
        .is('pinned_at', null).not('published_at', 'is', null).order('published_at', { ascending: false }).limit(PAGE);
      if (pageParam) q = q.lt('published_at', pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return withAuthors((data as unknown as CommunityPost[]).filter((p) => !p.pinned_at));
    },
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1]!.published_at : undefined),
  });
  return { pinned, rest };
}

function FeedPost({ post, author, staffIds }: { post: CommunityPost; author: string; staffIds: Set<string> }) {
  const [open, setOpen] = useState(Boolean(post.pinned_at));
  return (
    <article aria-label={post.title || `Post by ${author}`} className="motion-rise px-4 py-5 sm:px-6">
      <PostContent post={post} author={author} />
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="-ml-1.5 mt-3 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13px] text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:min-h-11">
        <MessageCircle aria-hidden className="size-3.5" /> {open ? 'Hide comments' : post.comments_enabled ? 'Comments' : 'Comments (closed)'}
      </button>
      {open && <CommentThread post={post} staffIds={staffIds} />}
    </article>
  );
}

export function CommunityPage() {
  const { pinned, rest } = useFeed();
  const staff = useStaffIds();
  const staffIds = staff.data ?? new Set<string>();
  const posts = [...(pinned.data ?? []), ...(rest.data?.pages.flat() ?? [])];
  const error = pinned.error ?? rest.error;

  return (
    <>
      <PageHeader title="Community">
        Posts from your mentor. Ask questions and discuss in the comments. Keep it respectful: no signals for sale, no guarantees, no personal financial advice.
      </PageHeader>
      {error ? <ErrorNotice error={error} onRetry={() => { void pinned.refetch(); void rest.refetch(); }} /> :
       pinned.isPending || rest.isPending ? <LoadingBlock label="Loading posts" /> :
       posts.length === 0 ? (
         <EmptyState icon={<MessageCircle className="size-7" />} title="No posts yet" action={<ButtonLink to="/trades" variant="secondary" size="sm">Open the journal</ButtonLink>}>Your mentor’s posts and announcements appear here.</EmptyState>
       ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-line [&>*+*]:border-t [&>*+*]:border-line">
            {posts.map((p) => <FeedPost key={p.id} post={p} author={p.author} staffIds={staffIds} />)}
          </div>
          {rest.hasNextPage && (
            <div className="flex justify-center"><Button variant="secondary" loading={rest.isFetchingNextPage} onClick={() => rest.fetchNextPage()}>Load more</Button></div>
          )}
        </div>
      )}
    </>
  );
}
