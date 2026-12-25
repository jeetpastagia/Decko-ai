"use client";

import Link from "next/link";
import { Instagram, Linkedin, Mail } from "lucide-react";
import { useAuth } from "@/features/auth/useAuth";
import { DeckoLogo } from "@/components/brand/DeckoLogo";
import { FEEDBACK_URL } from "./links";

const appVersion = (process.env.NEXT_PUBLIC_APP_VERSION ?? "").replace(/^(\d+\.\d+)\.0$/, "$1") || "3.0";

/** Public contact details the owner chose to show (2026-12-25). Nothing else personal goes here. */
export const CREATOR = {
  name: "Jeet Pastagia",
  linkedin: "https://www.linkedin.com/in/jeet-pastagia-575811393/",
  instagram: "https://www.instagram.com/jeetpastagia/",
  instagramWork: "https://www.instagram.com/built_by_jeet/",
  email: "jeetpastagia@gmail.com"
};

const product: [string, string][] = [
  ["New presentation", "/create"],
  ["Templates", "/templates"],
  ["Redesign a PowerPoint", "/redesign"],
  ["Brand kit", "/brand"],
  ["Try the demo", "/present?sample=demo"]
];

const workspace: [string, string][] = [
  ["Home", "/"],
  ["My presentations", "/presentations"],
  ["Settings", "/settings"]
];

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The footer under every app screen: product links, help, the maker and how to reach them. */
export function SiteFooter() {
  const auth = useAuth();
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer" aria-label="Site footer">
      <div className="site-footer-grid">
        <div className="site-footer-brand">
          <span className="site-footer-logo"><DeckoLogo size={26} /> decko<span className="brand-ai"> AI</span></span>
          <p>Describe an idea. Decko writes the slides, designs them and brings them to life with motion and 3D.</p>
          <div className="site-footer-social">
            <a href={CREATOR.linkedin} {...external} aria-label="LinkedIn: Jeet Pastagia"><Linkedin size={16} /></a>
            <a href={CREATOR.instagram} {...external} aria-label="Instagram: @jeetpastagia"><Instagram size={16} /></a>
            <a href={`mailto:${CREATOR.email}`} aria-label={`Email ${CREATOR.email}`}><Mail size={16} /></a>
          </div>
        </div>

        <nav aria-label="Product" className="site-footer-col">
          <h2>Product</h2>
          {product.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </nav>

        <nav aria-label="Workspace" className="site-footer-col">
          <h2>Workspace</h2>
          {workspace.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
          {auth.status === "signed-in" ? <Link href="/account">Account &amp; usage</Link> : auth.status === "signed-out" ? <Link href="/login">Sign in</Link> : null}
          <a href={FEEDBACK_URL} {...external}>Help &amp; feedback</a>
        </nav>

        <div className="site-footer-col">
          <h2>Contact</h2>
          <a href={`mailto:${CREATOR.email}`}>{CREATOR.email}</a>
          <a href={CREATOR.linkedin} {...external}>LinkedIn</a>
          <a href={CREATOR.instagram} {...external}>Instagram · @jeetpastagia</a>
          <a href={CREATOR.instagramWork} {...external}>Instagram · @built_by_jeet</a>
        </div>
      </div>

      <div className="site-footer-bottom">
        <span>© {year} Decko AI · Made by <a href={CREATOR.linkedin} {...external}>{CREATOR.name}</a></span>
        <span>Ideas, beautifully presented. · Version {appVersion}</span>
      </div>
    </footer>
  );
}
