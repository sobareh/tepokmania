"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type PlayerOption = { id: string; name: string };

export function PlayerPicker({ players, value, onSelect }: { players: PlayerOption[]; value: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const player = players.find(({ id }) => id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id="deposit-player" type="button" variant="outline" aria-expanded={open} className="h-auto min-h-11 w-full justify-between whitespace-normal" disabled={!players.length}>
          <span className="min-w-0 break-words text-left">{player?.name ?? (players.length ? "Pilih pemain" : "Belum ada pemain aktif")}</span>
          <ChevronsUpDown className="shrink-0 opacity-70" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] p-0">
        <Command>
          <CommandInput placeholder="Cari nama pemain" aria-label="Cari nama pemain" />
          <CommandList>
            <CommandEmpty>Pemain tidak ditemukan.</CommandEmpty>
            <CommandGroup>
              {players.map((candidate) => (
                <CommandItem key={candidate.id} value={candidate.id} keywords={[candidate.name]} className="min-h-11 break-words"
                  onSelect={() => { onSelect(candidate.id); setOpen(false); }}>
                  <Check size={17} className={cn("shrink-0", candidate.id !== value && "opacity-0")} />{candidate.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
