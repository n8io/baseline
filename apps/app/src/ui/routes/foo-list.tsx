import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";
import { data, Form, href, Link, redirect, useNavigation } from "react-router";
import { z } from "zod";
import {
	FooCreateInput,
	type FooError,
	FooListInput,
	fooErrorStatus,
} from "#contexts/foo/index.ts";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#ui/components/table.tsx";
import { fooUseCasesContext } from "#ui/context.ts";
import type { Route } from "./+types/foo-list.ts";

const fooErrorThrow = ({ message, type }: FooError): never => {
	throw data({ type, message }, { status: fooErrorStatus[type] });
};

// The page needs a title: a screen reader announces it first, and axe requires one.
export const meta: Route.MetaFunction = () => [{ title: "Foos" }];

export const loader = async (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	const cursor = new URL(args.request.url).searchParams.get("cursor");
	const input = FooListInput.parse(cursor === null ? {} : { cursor });
	const result = await args.context
		.get(fooUseCasesContext)
		.fooList(actor, input);
	if (!result.ok) {
		return fooErrorThrow(result.error);
	}
	return { items: result.value.items, nextCursor: result.value.nextCursor };
};

export const action = async (args: Route.ActionArgs) => {
	const actor = authnClientPageActorRequire(args);
	const formData = await args.request.formData();
	const name = String(formData.get("name") ?? "");
	const values = { name };
	const parsed = FooCreateInput.safeParse({ name });
	if (!parsed.success) {
		return data(
			{ errors: z.flattenError(parsed.error).fieldErrors, values },
			{ status: 400 },
		);
	}
	const result = await args.context
		.get(fooUseCasesContext)
		.fooCreate(actor, parsed.data);
	if (!result.ok) {
		if (result.error.type === "FooNameTaken") {
			return data(
				{ errors: { name: [result.error.message] }, values },
				{ status: fooErrorStatus.FooNameTaken },
			);
		}
		return fooErrorThrow(result.error);
	}
	return redirect(href("/foos/:fooId", { fooId: result.value.id }));
};

const FooList = ({ actionData, loaderData }: Route.ComponentProps) => {
	const navigation = useNavigation();
	const submitting = navigation.state === "submitting";
	const nameErrors = actionData?.errors.name;
	return (
		<Page>
			<PageTitle>Foos</PageTitle>
			<Card>
				<CardHeader>
					<CardTitle>New foo</CardTitle>
				</CardHeader>
				<CardContent>
					<Form method="post" className="space-y-3">
						<div className="space-y-2">
							<Label htmlFor="name">Name</Label>
							<Input
								aria-describedby={nameErrors ? "name-error" : undefined}
								aria-invalid={nameErrors ? true : undefined}
								defaultValue={actionData?.values.name ?? ""}
								id="name"
								name="name"
								required
							/>
							{nameErrors ? (
								<FieldError id="name-error">{nameErrors.join(" ")}</FieldError>
							) : null}
						</div>
						<Button disabled={submitting} type="submit">
							{submitting ? "Creating…" : "Create"}
						</Button>
					</Form>
				</CardContent>
			</Card>
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Name</TableHead>
						<TableHead>Created</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{loaderData.items.length === 0 ? (
						<TableRow>
							<TableCell className="text-muted-foreground" colSpan={2}>
								No foos yet.
							</TableCell>
						</TableRow>
					) : (
						loaderData.items.map((foo) => (
							<TableRow key={foo.id}>
								<TableCell>
									<Link
										className="underline"
										to={href("/foos/:fooId", { fooId: foo.id })}
									>
										{foo.name}
									</Link>
								</TableCell>
								<TableCell>
									{foo.createdAt.toISOString().slice(0, 10)}
								</TableCell>
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
			{loaderData.nextCursor ? (
				<Link
					className="underline"
					to={{
						search: new URLSearchParams({
							cursor: loaderData.nextCursor,
						}).toString(),
					}}
				>
					Next page
				</Link>
			) : null}
		</Page>
	);
};

export default FooList;
