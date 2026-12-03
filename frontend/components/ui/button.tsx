import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva("button", {
  variants: {
    variant: { default: "button-primary", outline: "button-outline", ghost: "button-ghost", danger: "button-danger" },
    size: { default: "button-default", sm: "button-small", icon: "button-icon", lg: "button-large" },
  },
  defaultVariants: { variant: "default", size: "default" },
});

export function Button({ asChild, className, variant, size, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component type={asChild ? undefined : "button"} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
