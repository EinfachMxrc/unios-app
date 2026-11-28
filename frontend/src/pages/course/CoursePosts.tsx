// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { Bell, MessageSquare } from 'lucide-react'
import { localDate } from '@/api'
import { Empty } from '@/components/State'
import { useT } from '@/i18n/useT'
import type { CoursePost } from '@/types'
import { MoodleLink } from './MoodleLink'

const FOLD_AFTER = 280

function Post({ post }: { post: CoursePost }) {
  const { t } = useT('courses')
  const [open, setOpen] = useState(false)
  const long = post.body.length > FOLD_AFTER
  return (
    <li>
      <article className="course-post" aria-labelledby={`post-${post.id}`}>
        <h3 id={`post-${post.id}`}>{post.title}</h3>
        <p className="course-post-meta">
          {[post.forum_name, post.author, post.created_at && localDate(post.created_at)].filter(Boolean).join(' · ')}
        </p>
        {post.body && <p className={`course-post-body ${long && !open ? 'is-folded' : ''}`}>{post.body}</p>}
        <div className="course-post-actions">
          {long && (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? t('showLess') : t('showMore')}
            </button>
          )}
          {post.replies !== null && post.replies > 0 && (
            <span>
              <MessageSquare size={13} aria-hidden="true" />
              {t('replies', { count: post.replies })}
            </span>
          )}
          <MoodleLink url={post.url} about={post.title} />
        </div>
      </article>
    </li>
  )
}

/** Announcements and forum posts, newest first, filterable by forum. */
export function CoursePosts({ posts }: { posts: CoursePost[] }) {
  const { t } = useT('courses')
  const [forum, setForum] = useState<string | null>(null)
  if (!posts.length) return <Empty icon={Bell} title={t('noPostsTitle')} text={t('noPostsText')} />
  const forums = [...new Set(posts.flatMap((post) => (post.forum_name ? [post.forum_name] : [])))].sort()
  const selected = forum && forums.includes(forum) ? forum : null
  return (
    <div className="course-posts">
      {forums.length > 1 && (
        <div className="course-filter" role="group" aria-label={t('forumFilter')}>
          {[null, ...forums].map((name) => (
            <button key={name ?? ''} type="button" aria-pressed={selected === name} onClick={() => setForum(name)}>
              {name ?? t('allForums')}
            </button>
          ))}
        </div>
      )}
      <ul>
        {posts
          .filter((post) => !selected || post.forum_name === selected)
          .map((post) => (
            <Post key={post.id} post={post} />
          ))}
      </ul>
    </div>
  )
}
