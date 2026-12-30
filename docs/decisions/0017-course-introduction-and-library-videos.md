# 0017. Course introduction and library videos in lessons

Date: 2026-12-30. Status: accepted (the owner asked for the behaviour; the design below is ours).

## Decision

- The introduction is a chapter with `is_intro`, fixed at position 0. Every other chapter starts at 1 (check constraint), and a course can have one introduction (unique index). Everything that sorts by `sort_order` shows it first, so the player, progress and certificates needed no change.
- A lesson has either its own uploaded file or a Video Library video (`lesson_assets.video_id`), never both. The library file is referenced, not copied, which saves storage on the Free plan.
- Access to a lesson is decided by the course, also when its file comes from the library. A lesson can therefore show a video that is a draft or members-only in the library.
- A library video cannot be deleted while a lesson uses it.
- `admin_add_course_video` creates the lesson and its video together. `admin_order_course` saves the whole order and refuses an outline that does not match the course, so two admins cannot undo each other's changes. Both run as the caller, under the existing admin policies.

## Consequences

- Marking a lesson as a free preview makes its library video public through that lesson. The editor says so next to the checkbox.
- Replacing a lesson's uploaded file deletes the old file from `course-media`, as covers and charts already did.
- Deploy migration `20261231000300` before the web app. `get-signed-media` does not need a new deploy, because `authorize_media` returns the bucket.
