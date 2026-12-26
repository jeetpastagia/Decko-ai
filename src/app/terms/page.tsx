import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/LegalPage";
import Link from "next/link";
import { CREATOR } from "@/components/shell/creator";

export const metadata: Metadata = { title: "Terms of use — Decko AI", description: "The simple rules for using Decko AI." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="26 December 2026" intro="By using Decko AI you agree to these simple rules. They're written to be read, not skimmed past.">
      <Section title="Your content is yours">
        <p>You own the prompts, files and presentations you create. You give Decko AI only the permission it needs to store them, send them to the AI and photo services described in the <Link href="/privacy">Privacy</Link> page, and show them back to you or to people you share a link with.</p>
      </Section>
      <Section title="Check what the AI writes">
        <p>AI can be wrong. Facts, numbers, quotes and sources in a generated deck may contain mistakes, so review them before you present, submit or publish. You are responsible for how you use the result.</p>
      </Section>
      <Section title="Fair use">
        <ul className="list-disc space-y-1 pl-5">
          <li>Don&apos;t use Decko AI for anything illegal, to harass people, or to create content that sexualises minors, promotes violence or spreads deliberate misinformation.</li>
          <li>Only upload files and photos you have the right to use.</li>
          <li>Don&apos;t try to get around the free limits, overload the service or access other people&apos;s decks.</li>
        </ul>
        <p>We may limit or close an account that breaks these rules.</p>
      </Section>
      <Section title="Free service, no guarantees">
        <p>Decko AI is offered free, as it is. Features and limits can change, and the service may sometimes be unavailable. Keep your own copies of important decks; exporting to PowerPoint or PDF is the easiest way.</p>
      </Section>
      <Section title="Changes and contact">
        <p>If these terms change, the date at the top changes too. Questions: <a href={`mailto:${CREATOR.email}`}>{CREATOR.email}</a>.</p>
      </Section>
    </LegalPage>
  );
}
