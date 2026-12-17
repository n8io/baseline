import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";
import { useLiveUpdates } from "@n8io/baseline-live/client";
import { useState } from "react";
import {
	data,
	Form,
	href,
	isRouteErrorResponse,
	Link,
	redirect,
	useNavigation,
} from "react-router";
import { z } from "zod";
import {
	type FooError,
	FooUpdateInput,
	fooCanDelete,
	fooCanUpdate,
	fooErrorStatus,
} from "#contexts/foo/index.ts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "#ui/components/alert-dialog.tsx";
import { Button } from "#ui/components/button.tsx";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "#ui/components/card.tsx";
import { FieldError } from "#ui/components/field-error.tsx";
import { Input } from "#ui/components/input.tsx";
import { Label } from "#ui/components/label.tsx";
import { Page, PageTitle } from "#ui/components/page.tsx";
import { fooUseCasesContext } from "#ui/context.ts";
import type { Route } from "./+types/foo-detail.ts";

const notFound = () =>
	data(
		{
			type: "FooNotFound" satisfies FooError["type"],
			message: "Foo not found",
		},
		{ status: fooErrorStatus.FooNotFound },
	);

const fooErrorThrow = ({ message, type }: FooError): never => {
	throw data({ type, message }, { status: fooErrorStatus[type] });
};

const fooIdParse = (params: { fooId?: string | undefined }) => {
	const parsed = FooUpdateInput.shape.fooId.safeParse(params.fooId);
	if (!parsed.success) {
		throw notFound();
	}
	return parsed.data;
};

// The page needs a title: a screen reader announces it first, and axe requires one.
export const meta: Route.MetaFunction = ({ loaderData }) => [
	{ title: loaderData?.foo.name ?? "Foo" },
];

export const loader = async (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	const fooId = fooIdParse(args.params);
	const result = await args.context
		.get(fooUseCasesContext)
		.fooGet(actor, { fooId });
	if (!result.ok) {
		return fooErrorThrow(result.error);
	}
	const foo = result.value;
	return {
		can: { delete: fooCanDelete(foo, actor), update: fooCanUpdate(foo, actor) },
		foo,
	};
};

export const action = async (args: Route.ActionArgs) => {
	const actor = authnClientPageActorRequire(args);
	const fooId = fooIdParse(args.params);
	const useCases = args.context.get(fooUseCasesContext);
	const formData = await args.request.formData();
	const intent = formData.get("intent");
	if (intent === "update") {
		const name = String(formData.get("name") ?? "");
		const values = { name };
		const parsed = FooUpdateInput.safeParse({ fooId, name });
		if (!parsed.success) {
			return data(
				{ errors: z.flattenError(parsed.error).fieldErrors, values },
				{ status: 400 },
			);
		}
		const result = await useCases.fooUpdate(actor, parsed.data);
		if (result.ok) {
			return { ok: true as const };
		}
		if (result.error.type === "FooNameTaken") {
			return data(
				{ errors: { name: [result.error.message] }, values },
				{ status: fooErrorStatus.FooNameTaken },
			);
		}
		return fooErrorThrow(result.error);
	}
	if (intent === "delete") {
		const result = await useCases.fooDelete(actor, { fooId });
		if (result.ok) {
			return redirect(href("/foos"));
		}
		return fooErrorThrow(result.error);
	}
	throw data(
		{ type: "ValidationFailed", message: "Unknown intent" },
		{ status: 400 },
	);
};

const FooDetail = ({ actionData, loaderData }: Route.ComponentProps) => {
	const { can, foo } = loaderData;
	// piece-start: live
	useLiveUpdates({ channel: "foo", id: foo.id });
	// piece-end: live
	const [open, setOpen] = useState(false);
	const navigation = useNavigation();
	const pendingIntent =
		navigation.state === "submitting"
			? navigation.formData?.get("intent")
			: undefined;
	const errors =
		actionData && "errors" in actionData ? actionData.errors : undefined;
	const values =
		actionData && "values" in actionData ? actionData.values : undefined;
	const nameErrors = errors?.name;
	return (
		<Page>
			<Link className="underline" to={href("/foos")}>
				Back to foos
			</Link>
			<Card>
				<CardHeader>
					<CardTitle>{foo.name}</CardTitle>
					<p className="text-sm text-muted-foreground">
						Created {foo.createdAt.toISOString().slice(0, 10)} · Updated{" "}
						{foo.updatedAt.toISOString().slice(0, 10)}
					</p>
				</CardHeader>
				<CardContent className="space-y-6">
					{can.update ? (
						<Form method="post" className="space-y-3">
							<input name="intent" type="hidden" value="update" />
							<div className="space-y-2">
								<Label htmlFor="name">Name</Label>
								<Input
									aria-describedby={nameErrors ? "name-error" : undefined}
									aria-invalid={nameErrors ? true : undefined}
									defaultValue={values?.name ?? foo.name}
									id="name"
									key={values?.name ?? foo.name}
									name="name"
									required
								/>
								{nameErrors ? (
									<FieldError id="name-error">
										{nameErrors.join(" ")}
									</FieldError>
								) : null}
							</div>
							<Button disabled={pendingIntent !== undefined} type="submit">
								{pendingIntent === "update" ? "Saving…" : "Save"}
							</Button>
						</Form>
					) : null}
					{can.delete ? (
						<Form id="foo-delete" method="post">
							<Button
								disabled={pendingIntent !== undefined}
								name="intent"
								onClick={(event) => {
									event.preventDefault();
									setOpen(true);
								}}
								type="submit"
								value="delete"
								variant="destructive"
							>
								{pendingIntent === "delete" ? "Deleting…" : "Delete"}
							</Button>
						</Form>
					) : null}
				</CardContent>
			</Card>
			{can.delete ? (
				<AlertDialog open={open} onOpenChange={setOpen}>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Delete this foo?</AlertDialogTitle>
							<AlertDialogDescription>
								This permanently deletes {foo.name}.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel</AlertDialogCancel>
							<AlertDialogAction asChild>
								<Button
									form="foo-delete"
									name="intent"
									type="submit"
									value="delete"
								>
									Delete
								</Button>
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			) : null}
		</Page>
	);
};

export default FooDetail;

export const ErrorBoundary = ({ error }: Route.ErrorBoundaryProps) => {
	// Branch on the error's type, not fooErrorStatus: a value import from the context would ship its code to the browser.
	const type = isRouteErrorResponse(error)
		? (error.data as { type?: FooError["type"] } | null)?.type
		: undefined;
	return (
		<Page>
			<PageTitle>
				{type === "FooNotFound"
					? "This foo does not exist."
					: type === "FooForbidden"
						? "You can't change this foo."
						: type === "FooPreconditionFailed"
							? "This foo changed since you read it. Reload and try again."
							: "Something went wrong."}
			</PageTitle>
			<Link className="underline" to={href("/foos")}>
				Back to foos
			</Link>
		</Page>
	);
};
