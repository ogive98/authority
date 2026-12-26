import * as React from "react";
import { Loader2 } from "lucide-react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * D294 buttons:
 * - primary = one visible CTA (Nouveau / Enregistrer) — solid accent, 6px radius
 * - secondary / outline / ghost = quiet underline
 */
const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none",
  {
    variants: {
      variant: {
        primary: "a-action-primary focus-visible:ring-2 focus-visible:ring-a-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-a-surface-1",
        secondary: "a-action-quiet px-2",
        outline: "a-action-quiet px-2",
        ghost: "a-action-quiet px-1.5",
        danger:
          "a-action-quiet text-a-danger hover:text-a-danger-fg [&::after]:bg-a-danger",
      },
      size: {
        sm: "h-8 px-3 text-[length:var(--a-text-sm)]",
        md: "h-9 px-4 text-[length:var(--a-text-sm)]", /* 36px */
        lg: "h-10 px-5 text-[length:var(--a-text-md)]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * État occupé (Lot 6) : libellé masqué mais conservé (aucun saut de
     * largeur), spinner centré, `aria-busy`, bouton non cliquable.
     * Ignoré avec `asChild` (Slot exige un enfant unique).
     */
    loading?: boolean;
  };

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, loading = false, disabled, children, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    const busy = loading && !asChild;
    return (
      <Comp
        className={cn(
          buttonVariants({ variant, size }),
          "rounded-[var(--a-radius-sm)]",
          className,
        )}
        ref={ref}
        disabled={asChild ? disabled : disabled || busy}
        aria-busy={busy || undefined}
        data-constitution=""
        data-variant={variant ?? "primary"}
        data-size={size ?? "md"}
        {...props}
      >
        {busy ? (
          <>
            <span className="inline-flex items-center gap-2 invisible">{children}</span>
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            </span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
