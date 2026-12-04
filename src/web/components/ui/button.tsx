import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn.ts";

// shadcn/ui-Button, angepasst an die Design-Tokens.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:text-ink-subtle",
  {
    variants: {
      variant: {
        default: "border border-control-line bg-surface text-ink shadow-card hover:bg-surface-muted",
        primary: "bg-accent text-on-accent hover:bg-accent-strong",
        ghost: "text-accent hover:bg-accent-soft",
      },
      size: {
        default: "px-3.5 py-1.5 text-[0.90625rem]",
        sm: "px-2.5 py-0.5 text-sm",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  /** Rendert das Kind (etwa einen Link) mit den Button-Stilen. */
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
