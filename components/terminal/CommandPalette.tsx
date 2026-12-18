"use client";

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";

const COMMANDS = [
  { id: "go-tape", label: "Llamados", hint: "1" },
  { id: "go-spreads", label: "Medianas", hint: "2" },
  { id: "go-cross", label: "Mercosur", hint: "3" },
  { id: "go-suppliers", label: "Proveedores", hint: "4" },
  { id: "go-watch", label: "Seguimiento", hint: "5" },
  { id: "sync", label: "Sincronizar fuentes", hint: "" },
  { id: "focus", label: "Ir a la búsqueda", hint: "/" },
  { id: "fx-reset", label: "Quitar cotización manual", hint: "" },
] as const;

export type CommandId = (typeof COMMANDS)[number]["id"];

export function isCommandId(value: string): value is CommandId {
  switch (value) {
    case "go-tape":
    case "go-spreads":
    case "go-cross":
    case "go-suppliers":
    case "go-watch":
    case "sync":
    case "focus":
    case "fx-reset":
      return true;
    default:
      return false;
  }
}

export function CommandPalette({
  open,
  onOpenChange,
  onRun,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRun: (id: CommandId) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="backdrop" />
      <DialogContent className="palette">
        <DialogTitle>Comandos</DialogTitle>
        <Command
          onAction={(value) => {
            if (!isCommandId(value)) return;
            onRun(value);
            onOpenChange(false);
          }}
        >
          <CommandInput aria-label="Buscar comandos" placeholder="Ir, sincronizar, cotización" />
          <CommandEmpty>Ningún comando coincide.</CommandEmpty>
          <CommandList>
            {COMMANDS.map((command) => (
              <CommandItem key={command.id} value={command.id}>
                <span>{command.label}</span>
                {command.hint ? <span className="sub">{command.hint}</span> : null}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
