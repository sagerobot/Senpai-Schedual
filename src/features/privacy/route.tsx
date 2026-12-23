import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { usePageTitle } from '../../hooks/usePageTitle';
import { SHOW_PARAM } from '../../routes/showParam';

/**
 * The privacy page. It describes what the code does today, so it changes in
 * the same commit as anything that stores visitor data or adds a service the
 * browser or server contacts. Move `UPDATED` with it.
 */
const UPDATED = 'December 22, 2026';
const ISSUES_URL = 'https://github.com/sagerobot/Senpai-Schedual/issues';

/** Everything the browser contacts on its own, besides our server. */
const SERVICES = [
  {
    name: 'AniList',
    href: 'https://anilist.co/terms',
    why: 'Show information, air times and most pictures.',
    gets: 'What you search for and which shows to look up, including the ones on your list. Never your scores or episodes.',
  },
  {
    name: 'YouTube (Google)',
    href: 'https://policies.google.com/privacy',
    why: 'Wide pictures for shows that have a trailer but no banner.',
    gets: 'Which picture to send.',
  },
  {
    name: 'Google Fonts',
    href: 'https://policies.google.com/privacy',
    why: 'The lettering on the page.',
    gets: 'Which fonts to send.',
  },
  {
    name: 'Jikan',
    href: 'https://jikan.moe',
    why: 'The MyAnimeList score and synopsis, when you open a show.',
    gets: "The show's MyAnimeList number.",
  },
  {
    name: 'Kitsu',
    href: 'https://kitsu.app/privacy',
    why: 'The Kitsu score and synopsis, when you open a show.',
    gets: "The show's title.",
  },
];

function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-xs text-accent-400 underline underline-offset-2 transition-colors hover:text-accent-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </a>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold text-fg">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-fg-faint">{children}</ul>;
}

export function PrivacyRoute() {
  const [searchParams] = useSearchParams();
  usePageTitle(searchParams.has(SHOW_PARAM) ? null : 'Privacy');

  return (
    <article className="max-w-2xl space-y-10 pb-8 leading-relaxed text-fg-secondary">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight text-fg">Privacy</h1>
        <p className="text-lg text-fg">
          Senpai has no accounts, no ads and no visitor tracking. Your list is saved in your own browser, not on our
          server.
        </p>
        <p className="text-sm text-fg-muted">Last updated {UPDATED}</p>
      </header>

      <Section title="What stays on your device">
        <p>
          Your library, watched episodes, scores and settings are saved in this browser&apos;s storage. There is no copy
          on our server, so we can&apos;t restore them if you clear them. The browser also keeps a copy of the site and
          recent show information so pages open faster. Senpai doesn&apos;t set any cookies.
        </p>
        <p>
          Files you import are read on your device and never uploaded. For a MyAnimeList export, the show numbers in it
          are sent to AniList to look the shows up. Season recap pictures are also made on your device.
        </p>
      </Section>

      <Section title="What reaches our server">
        <List>
          <li>
            <strong className="font-semibold text-fg">Your internet address.</strong> Every website sees this. We hold it
            in memory for up to 20 minutes, only to limit how many requests one visitor can make. Our own log of requests
            leaves it out.
          </li>
          <li>
            <strong className="font-semibold text-fg">For You.</strong> When you open that page, your browser may send
            the numbers of the shows you have and of picks you dismissed, plus your average scores for your 15
            best-rated series. We use them to find recommendations and don&apos;t save them. We ask AniList about those
            15 series without saying who is asking or what you scored them.
          </li>
          <li>
            <strong className="font-semibold text-fg">Shows and episodes you open.</strong> The server may be asked for a
            summary or the community&apos;s reaction. It gets the show and episode number.
          </li>
          <li>
            <strong className="font-semibold text-fg">Reports.</strong> If you report a community reading, we count the
            report by show, episode and reason, not by who sent it.
          </li>
        </List>
        <p>
          The site is hosted by <A href="https://render.com/privacy">Render</A>, with{' '}
          <A href="https://www.cloudflare.com/privacypolicy/">Cloudflare</A> in front of it. They handle every visit for
          us and may keep their own logs, including your internet address.
        </p>
      </Section>

      <Section title="Other services your browser contacts">
        <p>
          Some things come straight from other services. Each one sees your internet address, your browser type and that
          the request came from Senpai, and has its own privacy rules.
        </p>
        <ul className="divide-y divide-edge rounded-card border border-edge bg-surface-1 shadow-e1">
          {SERVICES.map((s) => (
            <li key={s.name} className="space-y-1 p-4">
              <h3 className="text-base font-semibold">
                <A href={s.href}>{s.name}</A>
              </h3>
              <p className="text-sm">{s.why}</p>
              <p className="text-sm text-fg-muted">
                <span className="font-medium text-fg-secondary">It gets:</span> {s.gets}
              </p>
            </li>
          ))}
        </ul>
        <p>
          Watch, discussion and other links open sites we don&apos;t run. If you add your own watch source, its links can
          include the show&apos;s title.
        </p>
      </Section>

      <Section title="AI">
        <p>
          Show summaries and community reactions are written by AI, from the show&apos;s own synopsis and public r/anime
          threads. Nothing about you is sent to an AI service. For You uses no AI.
        </p>
      </Section>

      <Section title="Your choices">
        <List>
          <li>
            <strong className="font-semibold text-fg">Take your list with you:</strong> Data &amp; Settings, then
            Download backup.
          </li>
          <li>
            <strong className="font-semibold text-fg">Delete it:</strong> Data &amp; Settings, then Clear all data. That
            removes it from this browser, which is the only place we keep it.
          </li>
        </List>
        <p>
          We don&apos;t sell your information or share it for advertising. We handle your internet address because we
          need it to run the site and stop abuse. Depending on where you live, you may have the right to ask what a site
          holds about you, to object, or to complain to a privacy regulator.
        </p>
        <p>Senpai isn&apos;t aimed at children under 13, and it never asks anyone for a name, email or age.</p>
      </Section>

      <Section title="Questions, problems and changes">
        <p>
          Senpai is a free project run by <A href="https://github.com/sagerobot">sagerobot</A>. To ask about privacy, or
          to report a problem or misuse, <A href={ISSUES_URL}>open an issue on GitHub</A>. Issues are public, so leave
          out anything personal.
        </p>
        <p>
          If Senpai starts handling your information differently, this page will change first, along with the date at the
          top.
        </p>
      </Section>

      <Section title="Where show information comes from">
        <p>
          Senpai uses <A href="https://anilist.co">AniList</A>, <A href="https://myanimelist.net">MyAnimeList</A> (through{' '}
          <A href="https://jikan.moe">Jikan</A>), <A href="https://kitsu.app">Kitsu</A> and discussions on{' '}
          <A href="https://www.reddit.com/r/anime">r/anime</A>. None of them run or endorse Senpai.
        </p>
      </Section>
    </article>
  );
}
