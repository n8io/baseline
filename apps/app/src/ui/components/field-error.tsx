import type * as React from "react";
import { cn } from "#ui/lib/utils.ts";

// Pair its `id` with the field's `aria-describedby`.
function FieldError({ className, ...props }: React.ComponentProps<"p">) {
	return (
		<p
			data-slot="field-error"
			className={cn("text-sm text-destructive", className)}
			{...props}
		/>
	);
}

export { FieldError };
