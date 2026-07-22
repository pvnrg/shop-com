"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { ChevronsUpDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type ComboboxOption = {
  value: string;
  label: string;
  description?: string;
  keywords?: string[];
};

export type SearchComboboxHandle = {
  focus: () => void;
  openAndFocus: () => void;
};

type SearchComboboxProps = {
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  /**
   * Fires synchronously when an option is picked, before the popover
   * finishes closing — the POS-style flow wants focus to land on the
   * row's quantity input immediately. Base UI's own `finalFocus` behavior
   * (restore focus to the trigger) is suppressed for this close so it
   * doesn't fight with that.
   */
  onSelectComplete?: () => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  disabled?: boolean;
};

export const SearchCombobox = forwardRef<SearchComboboxHandle, SearchComboboxProps>(
  function SearchCombobox(
    {
      options,
      value,
      onValueChange,
      onSelectComplete,
      placeholder = "Select…",
      searchPlaceholder = "Search…",
      emptyText = "No results found.",
      className,
      disabled,
    },
    ref
  ) {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const justSelectedRef = useRef(false);

    useImperativeHandle(ref, () => ({
      focus: () => triggerRef.current?.focus(),
      openAndFocus: () => {
        triggerRef.current?.focus();
        setOpen(true);
      },
    }));

    const selected = options.find((option) => option.value === value);

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          ref={triggerRef}
          render={
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className={cn(
                "w-full justify-between font-normal",
                !selected && "text-muted-foreground",
                className
              )}
            />
          }
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent
          className="w-[320px] p-0"
          align="start"
          finalFocus={() => (justSelectedRef.current ? false : true)}
        >
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.label}
                    keywords={option.keywords}
                    data-checked={option.value === value}
                    onSelect={() => {
                      justSelectedRef.current = true;
                      onValueChange(option.value);
                      setOpen(false);
                      onSelectComplete?.();
                      queueMicrotask(() => {
                        justSelectedRef.current = false;
                      });
                    }}
                  >
                    <div className="flex flex-col">
                      <span>{option.label}</span>
                      {option.description && (
                        <span className="text-xs text-muted-foreground">{option.description}</span>
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    );
  }
);
