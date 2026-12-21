"use client";

import type { ChatRequestOptions, CreateMessage, Message } from "ai";
import type { SearchGroupId } from "@javin/shared/lib/utils/utils";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLocalStorage } from "usehooks-ts";

interface SuggestedActionsProps {
  chatId: string;
  isLoggedIn: boolean;
  setSelectedGroup: (group: SearchGroupId) => void;
  append: (
    message: Message | CreateMessage,
    chatRequestOptions?: ChatRequestOptions
  ) => Promise<string | null | undefined>;
}

// `label` is what the button shows, when the full prompt is too long to read.
const categories: {
  title: string;
  description: string;
  prompts: { prompt: string; label?: string }[];
}[] = [
  {
    title: "Wallets",
    description: "See what any address owns, and what it did.",
    prompts: [
      { prompt: "What is vitalik.eth holding right now?" },
      { prompt: "What staking positions does vitalik.eth have?" },
    ],
  },
  {
    title: "Tokens and protocols",
    description: "Prices, supply and money deposited.",
    prompts: [
      { prompt: "How much money is in Aave, and on which chains?" },
      { prompt: "Price, market cap and supply of PENDLE" },
    ],
  },
  {
    title: "Transactions and news",
    description: "Decode a hash, or catch up.",
    prompts: [
      {
        prompt:
          "Explain this transaction in plain English: 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060",
        label: "Explain this transaction in plain English: 0x5c504ed4…1b22060",
      },
      { prompt: "What changed on Ethereum this week?" },
    ],
  },
];

export function SuggestedActions({
  chatId,
  isLoggedIn,
  setSelectedGroup,
  append,
}: SuggestedActionsProps) {
  const [, setChatMode] = useLocalStorage<SearchGroupId>(
    "chatMode",
    "on_chain"
  );

  const router = useRouter();

  const ask = (prompt: string) => {
    if (!isLoggedIn) {
      router.push("/login");
      toast.error("Please login to continue", { position: "bottom-center" });
      return;
    }
    window.history.replaceState({}, "", `/chat/${chatId}`);

    // These questions need the on-chain tools, whichever mode was last used.
    setChatMode("on_chain");
    setSelectedGroup("on_chain");
    append({ role: "user", content: prompt }, { body: { group: "on_chain" } });
  };

  return (
    <div className="mx-auto grid w-full max-w-6xl shrink-0 gap-8 px-4 pb-10 pt-6 md:grid-cols-3 md:gap-12 md:px-6 md:pt-10">
      {categories.map(({ title, description, prompts }) => (
        <section
          key={title}
          className="relative flex flex-col md:[&:not(:first-child)]:before:absolute md:[&:not(:first-child)]:before:inset-y-0 md:[&:not(:first-child)]:before:-left-6 md:[&:not(:first-child)]:before:border-l before:border-border"
        >
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mb-4 mt-0.5 text-[15px] text-muted-foreground">
            {description}
          </p>
          <div className="flex flex-col gap-2.5">
            {prompts.map(({ prompt, label }) => (
              <button
                key={prompt}
                type="button"
                onClick={() => ask(prompt)}
                className="flex min-h-14 items-center rounded-[10px] border bg-card p-4 text-left leading-snug transition-colors [overflow-wrap:anywhere] hover:border-javinOrange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-javinOrange md:min-h-[78px]"
              >
                {label ?? prompt}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
