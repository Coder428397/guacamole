-- 마을 민원 창구 — Supabase에 진행 내용을 저장할 표
-- Supabase 대시보드 → SQL Editor 에 이 파일 내용을 붙여 넣고 Run 을 누르세요. (한 번만)

create table if not exists public.dotori_state (
  key        text primary key,            -- village_A … village_E, settings, reports, aiLog, aiTest, cityMerge
  value      jsonb,
  rev        text not null default '',    -- 내용이 바뀔 때마다 서버가 새로 적는 표시
  updated_at timestamptz not null default now()
);

-- 서버(비밀 키)만 읽고 쓸 수 있게 한다.
-- 줄 단위 보안(RLS)을 켜고 정책을 두지 않으면 공개 키로는 아무것도 보이지 않고, 비밀 키만 통과한다.
alter table public.dotori_state enable row level security;
revoke all on public.dotori_state from anon, authenticated;
grant select, insert, update, delete on public.dotori_state to service_role;

-- 한 프로젝트에 여러 사이트의 표를 함께 둘 때를 위해: 표 이름 앞에 사이트 이름(dotori_)을 붙이고, 무엇인지 적어 둔다
comment on table public.dotori_state is '마을 민원 창구(dotori-city): 진행 내용. 서버의 비밀 키로만 읽고 쓴다.';

-- 표를 새로 만든 뒤 API가 바로 알아보게 한다
notify pgrst, 'reload schema';
