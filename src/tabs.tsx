"use client";

import * as React from "react";
import type { MarkdownRenderer } from "vocs";
import { applyChosenTab, htmlAttr, storageKey } from "./tabs-script";

// Drop-in replacement for vocs' <Tabs>/<Tab>, same props.
//
// Vocs server-renders the first tab and switches to the chosen one only after
// hydration, so a reader who picked Foundry saw Hardhat until scripts loaded.
// Here an inline script in _layout.tsx marks <html> with the chosen tab before
// the page paints, and CSS shows the matching panel, so the right tab is there
// from the first frame. The choice is kept in localStorage, so it carries
// across pages; a `?<stateKey>=` param (shared links) wins for its page.
// A new stateKey needs its own chosenTabScript in _layout.tsx.

const CHANGE_EVENT = "tabs:change";

function chooseTab(key: string, value: string) {
  document.documentElement.setAttribute(htmlAttr(key), value);
  try {
    localStorage.setItem(storageKey(key), value);
  } catch {}
  const url = new URL(location.href);
  url.searchParams.set(key, value);
  history.replaceState(history.state, "", url);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

const toKebabCase = (str: string) =>
  str
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();

const BASE_CSS = `
.se-tabs > [role="tablist"] { display: flex; border-bottom: 1px solid var(--vocs-border-color-primary); }
.se-tabs > [role="tablist"] > [role="tab"] {
  display: flex; align-items: center; height: 2.5rem; margin-bottom: -1px; padding: 0 0.5rem;
  border: 0; border-bottom: 1.5px solid transparent; background: none; cursor: pointer;
  font: inherit; font-size: 15px; font-weight: 350; color: var(--vocs-text-color-secondary);
  transition: color 0.1s, border-color 0.1s;
}
.se-tabs > [role="tabpanel"] { display: none; padding-top: 1rem; }
:where(.se-tabs > [role="tabpanel"] > :not(:last-child)) { margin-block-end: calc(var(--vocs-spacing) * 6); }
`;

// Shows the chosen tab of one group: the value in the <html> attribute, or
// the first tab when there is none or it is not one of this group's tabs.
function activeTabCss(key: string, values: string[]) {
  const attr = htmlAttr(key);
  const conditions = [
    ...values.map((value) => [`html[${attr}="${value}"]`, value]),
    [`html${values.map((v) => `:not([${attr}="${v}"])`).join("")}`, values[0]],
  ];
  const selector = (child: string) =>
    conditions
      .map(([html, value]) => `${html} .se-tabs[data-tabs="${key}"] > ${child}[data-tab="${value}"]`)
      .join(",\n");
  return `
${selector('[role="tabpanel"]')} { display: block; }
${selector('[role="tablist"] > [role="tab"]')} {
  border-bottom-color: var(--vocs-color-accent7); color: var(--vocs-text-color-heading); font-weight: 500;
}`;
}

export function Tabs({ stateKey, children }: Tabs.Props) {
  const tabs = React.Children.toArray(children).filter(
    (child): child is React.ReactElement<Tab.Props> =>
      React.isValidElement<Tab.Props>(child) && typeof child.props.title === "string",
  );
  const values = tabs.map((tab) => toKebabCase(tab.props.title));
  const id = React.useId();

  // Only for aria-selected and focus order; what is visible comes from CSS.
  const chosen = React.useSyncExternalStore(
    subscribe,
    () => document.documentElement.getAttribute(htmlAttr(stateKey)),
    () => null,
  );
  const active = chosen && values.includes(chosen) ? chosen : values[0];

  // After client-side navigation the inline script does not run again, so
  // apply the choice here, still before paint.
  React.useLayoutEffect(() => {
    applyChosenTab(stateKey);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [stateKey]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (values.indexOf(active) + step + values.length) % values.length;
    chooseTab(stateKey, values[next]);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      className="se-tabs"
      data-tabs={stateKey}
    >
      <style
        href="se-tabs"
        precedence="default"
      >
        {BASE_CSS}
      </style>
      <style
        href={`se-tabs-${stateKey}-${values.join("-")}`}
        precedence="default"
      >
        {activeTabCss(stateKey, values)}
      </style>
      <div
        role="tablist"
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, i) => (
          <button
            key={values[i]}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel-${i}`}
            aria-selected={values[i] === active}
            tabIndex={values[i] === active ? 0 : -1}
            data-tab={values[i]}
            onClick={() => chooseTab(stateKey, values[i])}
          >
            {tab.props.title}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={values[i]}
          role="tabpanel"
          id={`${id}-panel-${i}`}
          aria-labelledby={`${id}-tab-${i}`}
          data-tab={values[i]}
          // vocs' content rhythm (e.g. tighter gap between paragraphs)
          data-v-content
        >
          {tab}
        </div>
      ))}
    </div>
  );
}

export declare namespace Tabs {
  type Props = { stateKey: string; children: React.ReactNode };
}

export function Tab({ children }: Tab.Props) {
  return <>{children}</>;
}

export declare namespace Tab {
  type Props = { title: string; children: React.ReactNode };
}

// How vocs writes these components into the page Markdown (llms.txt, .md
// pages): every tab, each under its own heading, as vocs does for its tabs.
export const markdown: Record<string, MarkdownRenderer> = {
  Tabs: (_props, element) => element.children(),
  Tab: (props, element) =>
    element.inline ? `${props.title}: ${element.children()}` : `### ${props.title}\n\n${element.children()}`,
};
