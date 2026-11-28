import type * as React from "react";
import { cn } from "#ui/lib/utils.ts";

function Page({ className, ...props }: React.ComponentProps<"main">) {
	return (
		<main
			data-slot="page"
			className={cn("mx-auto max-w-2xl space-y-4 p-4 sm:p-6", className)}
			{...props}
		/>
	);
}

function PageTitle({ className, ...props }: React.ComponentProps<"h1">) {
	return (
		<h1
			data-slot="page-title"
			className={cn("text-2xl font-semibold", className)}
			{...props}
		/>
	);
}

export { Page, PageTitle };
