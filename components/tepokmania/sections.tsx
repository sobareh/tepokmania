import { Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-[1.7rem] leading-tight font-extrabold tracking-[-0.045em] text-primary sm:text-[2.1rem]">{title}</h1>
        <p className="mt-1 max-w-[55ch] text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon = Inbox, action }: {
  title: string; description: string; icon?: LucideIcon; action?: ReactNode;
}) {
  return (
    <Card className="border-dashed py-0 shadow-none">
      <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
        <span className="mb-1 rounded-xl bg-secondary p-3 text-primary"><Icon size={22} aria-hidden /></span>
        <h2 className="font-heading font-bold text-primary">{title}</h2>
        <p className="max-w-[40ch] text-sm text-muted-foreground">{description}</p>
        {action}
      </CardContent>
    </Card>
  );
}
