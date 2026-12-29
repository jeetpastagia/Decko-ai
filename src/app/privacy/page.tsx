import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/LegalPage";
import { CREATOR } from "@/components/shell/creator";

export const metadata: Metadata = { title: "Privacy — Decko AI", description: "What Decko AI stores, what it sends to other services, and how to delete it." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="29 December 2026" intro="Decko AI is a small, independent project. This page explains in plain words what we store, which services see your content, and how you remove it. We don't sell your data and we don't show ads.">
      <Section title="What stays in your browser">
        <p>Without an account, your latest deck, your settings (appearance, animations, list view, favourites) and your Brand Kit are saved in this browser only (local storage). Clearing your browser data removes them. We can&apos;t see them.</p>
      </Section>
      <Section title="What we store when you have an account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Your email address and sign-in details (handled by Supabase, our database and sign-in provider).</li>
          <li>The presentations you save, and photos or 3D models you upload to them.</li>
          <li>Daily usage counters, so free limits work.</li>
          <li>Whether your first deck worked: how many tries it took and the error code if one failed. Never what you wrote.</li>
          <li>Feedback you send from Help &amp; feedback. Only the Decko team can read it.</li>
          <li>Share links you create. Anyone with a link can view that deck until you turn the link off.</li>
        </ul>
        <p>A guest trial uses an anonymous account with the same rules, without an email address.</p>
      </Section>
      <Section title="What other services see">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Google Gemini</strong> writes your outlines and slides. Your prompt, settings, attached files and, for editor AI tools, the slides involved are sent to Google to produce the result. Google&apos;s own terms apply to that processing.</li>
          <li><strong>Google Search</strong> (through Gemini) is used only when you turn on &quot;Research the web&quot;.</li>
          <li><strong>Unsplash</strong> receives short search words (for example &quot;solar panels&quot;) to find photos, never your prompt or deck.</li>
          <li><strong>Vercel</strong> hosts the website.</li>
        </ul>
        <p>Decko AI doesn&apos;t use advertising or analytics trackers. Our server logs record errors and timings, not your prompts, files or slide text.</p>
      </Section>
      <Section title="Your choices">
        <ul className="list-disc space-y-1 pl-5">
          <li>Delete any presentation from My presentations.</li>
          <li>Delete your whole account from Account &amp; usage. Your presentations, uploads and share links are deleted with it.</li>
          <li>Don&apos;t put passwords, ID numbers or other sensitive personal data into prompts or attached files.</li>
        </ul>
      </Section>
      <Section title="Contact">
        <p>Questions or a removal request: <a href={`mailto:${CREATOR.email}`}>{CREATOR.email}</a>.</p>
      </Section>
    </LegalPage>
  );
}
