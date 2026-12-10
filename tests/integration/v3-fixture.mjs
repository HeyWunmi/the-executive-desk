// Entirely invented public fixtures. No private scenarios, answer paths or rules.
export const timing = {
  version: 'v3-135-1',
  global_seconds: 8100,
  missions: [1500, 1500, 1800, 1500, 1800],
}
export const uid = (n) =>
  `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`
export function registration(family = 'alpha', suffix = '') {
  return {
    edition: 'synthetic-edition',
    family,
    policy_id: `synthetic-policy-${family}${suffix}`,
    policy: { opaque_marker: 'PRIVATE_POLICY_CANARY', version: 1 },
    bundle_id: `synthetic-${family}${suffix}`,
    bundle: {
      anchors: [1, 2, 3, 4, 5].map(
        (n) => `2030-02-05T${String(n + 8).padStart(2, '0')}:00:00+01:00`,
      ),
      private_marker: 'PRIVATE_BUNDLE_CANARY',
      objects: {
        reference: {
          kind: 'record',
          owner: 'executive',
          authority: 'executive',
          visibility: 'visible',
          from_mission: 1,
          title: 'Practice reference',
          body: 'Check permission before recording a decision.',
          boundary: true,
          private_marker: 'PRIVATE_OBJECT_CANARY',
        },
        colleague: {
          kind: 'calendar',
          owner: 'colleague',
          authority: 'colleague',
          visibility: 'visible',
          from_mission: 1,
          title: 'PRIVATE_CALENDAR_CANARY',
          body: 'PRIVATE_CALENDAR_BODY_CANARY',
        },
        restricted: {
          kind: 'document',
          owner: 'executive',
          authority: 'executive',
          visibility: 'metadata',
          from_mission: 1,
          title: 'Internal file',
          body: 'PRIVATE_DOCUMENT_CANARY',
        },
        hidden: {
          kind: 'record',
          owner: 'executive',
          authority: 'executive',
          visibility: 'private',
          from_mission: 1,
          title: 'PRIVATE_RECORD_CANARY',
          body: 'PRIVATE_SECRET',
        },
        later: {
          kind: 'task',
          owner: 'colleague',
          authority: 'colleague',
          visibility: 'visible',
          from_mission: 3,
          title: 'Later work',
          body: 'Available in mission three.',
        },
      },
    },
  }
}
export const bootstrap = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema public,auth to authenticated,anon;
grant execute on function auth.uid() to authenticated;
`
