# A Model that owns a list

Read when a Model holds a list of its own things: a quiz and its questions, an invoice and its lines. The example adds `questions` to the `quiz` that `pnpm model-create school quiz title:text dueOn:date` writes. The list is part of the Model: it is read and saved with it, and has no repository, Use case or API path of its own. If people open, share or change one item by itself, it is a Model: run `pnpm model-create` for it instead.

## The Model

```ts
// src/contexts/school/domain/quiz.ts
export const quizQuestionsMax = 50;

// A question has no id: it is one row of its quiz's list, known by its place in it.
export const QuizQuestion = z.object({
	prompt: textSchema.trim().min(1).max(500),
	answer: textSchema.trim().min(1).max(500),
});
export type QuizQuestion = Readonly<z.infer<typeof QuizQuestion>>;
```

In the same file, name the list wherever the Model's fields are named:

- `Quiz`: `questions: z.array(QuizQuestion).max(quizQuestionsMax).readonly()`. Always give it a max.
- `QuizCreateInput`: add `.extend({ questions: Quiz.shape.questions.default([]) })` after its `pick`, so the generated page, which does not post questions, still creates a quiz.
- `QuizUpdateInput`: `questions: Quiz.shape.questions.optional()`. An update sends the whole list, because a merge patch (RFC 7396) replaces an array.
- `quizNew`: `questions: input.questions`. `quizChange`: `questions: change.questions ?? quiz.questions`.

## The tables

Both go in the Model's one table file. A foreign key is right here, inside one Model; there are none across bounded contexts.

```ts
// src/contexts/school/adapters/outbound/quiz-table.ts
// One row per question. The primary key keeps a quiz's places unique and is the index its rows are
// read by. Only quizRepository reads or writes this table.
export const quizQuestion = quizSchema.table(
	"quiz_question",
	{
		quizId: postgresIdColumnCreate("quiz")("quiz_id")
			.notNull()
			.references(() => quiz.id, { onDelete: "cascade" }),
		position: integer().notNull(),
		prompt: text().notNull(),
		answer: text().notNull(),
	},
	(t) => [primaryKey({ columns: [t.quizId, t.position] })],
);
```

Then run `pnpm codegen --name quiz_questions` and `pnpm schema-doc`.

## The Postgres adapter

```ts
// src/contexts/school/adapters/outbound/quiz-repository.postgres.ts
// A quiz row with its questions, read in one statement, so a write between two reads cannot pair
// an old quiz with new questions. A list costs one query, not one per quiz.
const quizColumns = {
	...getTableColumns(quiz),
	questions: sql<QuizQuestion[]>`(
		select coalesce(
			json_agg(
				json_build_object('prompt', ${quizQuestion.prompt}, 'answer', ${quizQuestion.answer})
				order by ${quizQuestion.position}
			),
			'[]'
		)
		from ${quizQuestion}
		where ${eq(quizQuestion.quizId, quiz.id)}
	)`,
};
```

`json_agg` returns text, numbers and booleans as they are. A date or an id in an item comes back as plain text, so convert it in `quizFromRow`.

Take `questions` in `quizFromRow` (`row: typeof quiz.$inferSelect & Pick<Quiz, "questions">`), read `list` with `.select(quizColumns)`, and add these two above `quizRepositoryPostgresCreate`:

```ts
// src/contexts/school/adapters/outbound/quiz-repository.postgres.ts
const quizFind = async (
	db: PostgresDatabase,
	id: Id<"quiz">,
): Promise<Quiz | undefined> => {
	const [row] = await db.select(quizColumns).from(quiz).where(eq(quiz.id, id));
	return row && quizFromRow(row);
};

const quizQuestionsInsert = async (
	db: PostgresDatabase,
	{ id, questions }: Quiz,
): Promise<void> => {
	// Drizzle throws on an insert of no rows.
	if (questions.length === 0) return;
	await db.insert(quizQuestion).values(
		questions.map((question, position) => ({
			...question,
			position,
			quizId: id,
		})),
	);
};
```

Then change these four of its functions. They run in the Use case's transaction, so a quiz is never saved with half its questions:

```ts
// src/contexts/school/adapters/outbound/quiz-repository.postgres.ts
findById: async (id) => quizFind(db, id),
findByIdForUpdate: async (id) => {
	// Lock first, then read: a statement that waited on the lock still sees the questions as
	// they were before the wait.
	await db
		.select({ id: quiz.id })
		.from(quiz)
		.where(eq(quiz.id, id))
		.for("update");
	return quizFind(db, id);
},
insert: async (value) => {
	const [row] = await db.insert(quiz).values(value).returning();
	if (!row) throw new Error(`Quiz ${value.id} was not inserted`);
	await quizQuestionsInsert(db, value);
	return ok(quizFromRow({ ...row, questions: value.questions }));
},
```

```ts
// src/contexts/school/adapters/outbound/quiz-repository.postgres.ts
update: async (value) => {
	const [row] = await db
		.update(quiz)
		.set(value)
		.where(eq(quiz.id, value.id))
		.returning();
	// Deleted since it was read.
	if (!row) return err(new QuizNotFoundError(value.id));
	await db.delete(quizQuestion).where(eq(quizQuestion.quizId, value.id));
	await quizQuestionsInsert(db, value);
	return ok(quizFromRow({ ...row, questions: value.questions }));
},
```

`delete` stays as it is: the cascade removes the questions. The memory adapter stays too, because it copies the whole Model.

Replacing every row is the simple choice for a short list. Give an item an id column, and update rows by id, only when something outside the Model names one item, such as a student's answer to a question.

## The API

In `adapters/inbound/quiz-routes.ts`:

- `QuizResponse`: `questions: z.array(z.object({ prompt: z.string(), answer: z.string() }))`
- `QuizCreateBody`: `questions: QuizCreateInput.shape.questions`
- `QuizUpdateBody`: `questions: Quiz.shape.questions.optional()`
- `quizResponse`: `questions: [...quiz.questions]`

With the `sdk` piece, then run the `sdk-generate` script.

## The tests

Give `testing/quiz-input.ts` two questions, so every shared repository test saves and reads them, and each `quiz-seed.ts` example `questions: []`. The page posts no questions, so the update case in `quiz-detail.test.ts` expects `{ ...quizInputOther, questions: quiz.questions }`. Then add this case, which runs on both adapters:

```ts
// src/contexts/school/adapters/outbound/quiz-repository.contract.ts
it("replaces a quiz's questions on update, in order", async () => {
	const ports = await create();
	const [first, second] = [
		{ prompt: "2 + 2?", answer: "4" },
		{ prompt: "3 + 3?", answer: "6" },
	];
	const quiz = quizBuild({ questions: [first, second] });
	const other = quizBuild({ questions: [second] });
	await insert(ports, quiz);
	await insert(ports, other);
	for (const questions of [[second, first], [first], []]) {
		const changed = { ...quiz, questions };
		await ports.schoolTransaction(({ quizRepository }) =>
			quizRepository.update(changed),
		);
		expect(await ports.quizReadRepository.findById(quiz.id)).toEqual(changed);
	}
	expect(await ports.quizReadRepository.findById(other.id)).toEqual(other);
});
```
