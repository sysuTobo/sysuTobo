import { writeFileSync } from 'node:fs';

const TOKEN = process.env.STATS_TOKEN || process.env.GITHUB_TOKEN;
const LOGIN = process.env.STATS_LOGIN || 'sysuTobo';
if (!TOKEN) {
  console.error('Missing STATS_TOKEN / GITHUB_TOKEN');
  process.exit(1);
}

const ENDPOINT = 'https://api.github.com/graphql';
const headers = {
  authorization: `bearer ${TOKEN}`,
  'content-type': 'application/json',
  'user-agent': 'sysutobo-profile-stats',
};

async function gql(query, variables) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data;
}

const iso = (d) => d.toISOString();

async function fetchProfile(login) {
  const { user } = await gql(
    `query($login:String!){ user(login:$login){ name login createdAt } }`,
    { login },
  );
  if (!user) throw new Error(`No such user: ${login}`);
  return user;
}

async function fetchContributions(login, startYear, now) {
  let commits = 0;
  let reviews = 0;
  const dayMap = new Map();
  const endYear = now.getUTCFullYear();

  for (let y = startYear; y <= endYear; y++) {
    const from = iso(new Date(Date.UTC(y, 0, 1)));
    const to = y === endYear ? iso(now) : iso(new Date(Date.UTC(y, 11, 31, 23, 59, 59)));
    const { user } = await gql(
      `query($login:String!,$from:DateTime!,$to:DateTime!){
        user(login:$login){ contributionsCollection(from:$from,to:$to){
          totalCommitContributions
          totalPullRequestReviewContributions
          contributionCalendar { weeks { contributionDays { date weekday contributionCount } } }
        } }
      }`,
      { login, from, to },
    );
    const c = user.contributionsCollection;
    commits += c.totalCommitContributions;
    reviews += c.totalPullRequestReviewContributions;
    for (const w of c.contributionCalendar.weeks) {
      for (const d of w.contributionDays) {
        dayMap.set(d.date, { weekday: d.weekday, count: d.contributionCount });
      }
    }
  }

  const days = [...dayMap.entries()]
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return { commits, reviews, days };
}

async function fetchAuthoredTotals(login) {
  const { user } = await gql(
    `query($login:String!){ user(login:$login){
      issues { totalCount }
      pullRequests(states: MERGED) { totalCount }
    } }`,
    { login },
  );
  return { mergedPrs: user.pullRequests.totalCount, issues: user.issues.totalCount };
}

async function fetchContributedTo(login) {
  const { user } = await gql(
    `query($login:String!){ user(login:$login){
      repositoriesContributedTo(first:1, includeUserRepositories:false,
        contributionTypes:[COMMIT,PULL_REQUEST,ISSUE,PULL_REQUEST_REVIEW]){ totalCount }
    } }`,
    { login },
  );
  return user.repositoriesContributedTo.totalCount;
}

async function fetchAuthoredCommits(login) {
  const res = await fetch(`https://api.github.com/search/commits?q=author:${encodeURIComponent(login)}&per_page=1`, {
    headers: { ...headers, accept: 'application/vnd.github.cloak-preview+json' },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`search/commits ${res.status}: ${body.message ?? ''}`);
  return body.total_count;
}

async function fetchLanguages(login) {
  const bytes = {};
  const colors = {};
  let cursor = null;
  let more = true;

  while (more) {
    const { user } = await gql(
      `query($login:String!,$cursor:String){ user(login:$login){
        repositories(first:100, ownerAffiliations:OWNER, isFork:false, after:$cursor){
          pageInfo { hasNextPage endCursor }
          nodes { languages(first:100, orderBy:{field:SIZE,direction:DESC}){ edges { size node { name color } } } }
        }
      } }`,
      { login, cursor },
    );
    const repos = user.repositories;
    for (const r of repos.nodes) {
      if (!r) continue;
      for (const e of r.languages?.edges ?? []) {
        bytes[e.node.name] = (bytes[e.node.name] || 0) + e.size;
        if (e.node.color) colors[e.node.name] = e.node.color;
      }
    }
    more = repos.pageInfo.hasNextPage;
    cursor = repos.pageInfo.endCursor;
  }

  const total = Object.values(bytes).reduce((s, b) => s + b, 0) || 1;
  return Object.entries(bytes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, b]) => ({
      name,
      pct: Math.round((b / total) * 1000) / 10,
      color: colors[name] ?? null,
    }));
}

function calculateStreaks(days) {
  let longest = 0;
  let run = 0;
  for (const d of days) {
    if (d.count > 0) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) current += 1;
    else if (i === days.length - 1) continue;
    else break;
  }
  return { currentStreak: current, longestStreak: longest };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildWeek(days) {
  const last7 = days.slice(-7);
  const md = (s) => {
    const t = new Date(`${s}T00:00:00Z`);
    return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
  };
  return {
    week: last7.map((d) => ({ day: WEEKDAYS[d.weekday], date: d.date, count: d.count })),
    weekStart: last7.length ? md(last7[0].date) : '',
    weekEnd: last7.length ? md(last7[last7.length - 1].date) : '',
  };
}

async function main() {
  const now = new Date();
  const profile = await fetchProfile(LOGIN);
  const startYear = new Date(profile.createdAt).getUTCFullYear();
  const contributions = await fetchContributions(LOGIN, startYear, now);
  let commits = contributions.commits;
  try {
    commits = await fetchAuthoredCommits(LOGIN);
  } catch (e) {
    console.warn(`authored-commit search failed, using contribution commits: ${e.message}`);
  }
  const authored = await fetchAuthoredTotals(LOGIN);
  const contributedTo = await fetchContributedTo(LOGIN);
  const langs = await fetchLanguages(LOGIN);
  const streaks = calculateStreaks(contributions.days);

  const out = {
    name: profile.name || LOGIN,
    login: profile.login,
    commits,
    mergedPrs: authored.mergedPrs,
    issues: authored.issues,
    reviews: contributions.reviews,
    contributedTo,
    ...streaks,
    contribYear: contributions.days.slice(-365).reduce((s, d) => s + d.count, 0),
    ...buildWeek(contributions.days),
    langs,
    updatedAt: iso(now),
  };

  writeFileSync('assets/stats-data.json', `${JSON.stringify(out, null, 2)}\n`);
  console.log(
    'wrote assets/stats-data.json',
    JSON.stringify({
      commits: out.commits,
      mergedPrs: out.mergedPrs,
      issues: out.issues,
      reviews: out.reviews,
      contributedTo: out.contributedTo,
      currentStreak: out.currentStreak,
      longestStreak: out.longestStreak,
      contribYear: out.contribYear,
      langs: out.langs.map((l) => `${l.name} ${l.pct}%`),
    }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
