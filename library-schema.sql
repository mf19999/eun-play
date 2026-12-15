create table if not exists public.library_books (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 book_key text not null,
 school_code text not null default 'B100002289' check (school_code = 'B100002289'),
 title text not null, author text not null default '', publisher text not null default '',
 pages integer check (pages > 1), isbn text not null default '', call_no text not null default '',
 priority text not null default '확인 필요' check (priority in ('확인 필요','필수','보충','보류')),
 unit text not null default '', created_at timestamptz not null default now(),
 primary key(owner_id,school_code,book_key)
);
alter table public.library_books enable row level security;
revoke all on public.library_books from anon, authenticated;
grant select, insert, update, delete on public.library_books to authenticated;
drop policy if exists library_owner on public.library_books;
create policy library_owner on public.library_books for all to authenticated
using (owner_id = (select auth.uid()) and (select auth.jwt()->>'email') = 'mf1999@naver.com')
with check (owner_id = (select auth.uid()) and (select auth.jwt()->>'email') = 'mf1999@naver.com');
