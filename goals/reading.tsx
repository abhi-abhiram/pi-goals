// The books being read: the page now, and how many a day finish each by its date.
import { Button, Card, Heading, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { type Action, EditIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Book, LIMITS } from "./contract.ts";
import { AddForm, type Field, Form, Hint, taken } from "./controls.tsx";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import { pagesToday } from "./reminders.ts";
import type { Write } from "./write.ts";

type Props = { readonly day: string; readonly write: Write | undefined; readonly action: Action };

const bookOf = (values: Readonly<Record<string, string>>) => ({
	title: (values.title ?? "").trim(),
	pages: Number(values.pages),
	by: values.by ?? "",
});

function useBookFields(book?: Book): readonly Field[] {
	const { t } = useMessages(messages);
	return [
		{ name: "title", label: t("bookTitle"), start: book?.title },
		{
			name: "pages",
			label: t("bookPages"),
			type: "number",
			start: book === undefined ? undefined : String(book.pages),
		},
		{ name: "by", label: t("bookBy"), type: "date", start: book?.by },
	];
}

export function Reading({ books, day, write, action }: Props & { readonly books: readonly Book[] }) {
	const { t } = useMessages(messages);
	const fields = useBookFields();
	return (
		<Card>
			<Stack gap="medium">
				<Heading level={2} size={4}>
					{t("reading")}
				</Heading>
				{books.map((book) => (
					<BookRow key={book.id} book={book} day={day} write={write} action={action} />
				))}
				{write !== undefined && books.length < LIMITS.books && (
					<AddForm
						label={t("addBook")}
						fields={fields}
						pending={action.pending}
						onSave={(values) => taken(action, (ctx) => write.addBook(bookOf(values), ctx))}
					/>
				)}
			</Stack>
		</Card>
	);
}

function BookRow({ book, day, write, action }: Props & { readonly book: Book }) {
	const { t, locale } = useMessages(messages);
	const [open, setOpen] = useState<"none" | "page" | "edit">("none");
	const fields = useBookFields(book);
	const close = () => setOpen("none");
	const pages = pagesToday(book, day);
	const by = new Date(`${book.by}T00:00:00Z`).toLocaleDateString(locale, {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	});
	if (write !== undefined && open === "edit")
		return (
			<Form
				fields={fields}
				submit={t("save")}
				pending={action.pending}
				onSave={(values) => taken(action, (ctx) => write.editBook({ id: book.id, ...bookOf(values) }, ctx))}
				onClose={close}
			>
				<Button
					hierarchy="tertiary"
					semantic="negative"
					onClick={() => action.run((ctx) => write.removeBook({ id: book.id }, ctx))}
				>
					{t("remove")}
				</Button>
			</Form>
		);
	return (
		<Stack gap="xSmall">
			<Stack direction="row" gap="small" align="center" wrap="nowrap">
				<Text className={styles.grow}>{book.title}</Text>
				{write !== undefined && (
					<IconButton aria-label={t("edit", book.title)} onClick={() => setOpen("edit")}>
						<EditIcon />
					</IconButton>
				)}
			</Stack>
			<Hint>{pages === 0 ? t("bookDone") : `${t("pace", book.page, book.pages, pages)} ${by}.`}</Hint>
			{write !== undefined &&
				(pages === 0 ? (
					<div>
						<Button
							hierarchy="secondary"
							onClick={() => action.run((ctx) => write.removeBook({ id: book.id }, ctx))}
						>
							{t("finished")}
						</Button>
					</div>
				) : open === "page" ? (
					<Form
						fields={[{ name: "page", label: t("pageNow"), type: "number" }]}
						submit={t("update")}
						pending={action.pending}
						onSave={({ page }) => taken(action, (ctx) => write.logPage({ id: book.id, page: Number(page) }, ctx))}
						onClose={close}
					/>
				) : (
					<div>
						<Button hierarchy="secondary" onClick={() => setOpen("page")}>
							{t("pageNow")}…
						</Button>
					</div>
				))}
		</Stack>
	);
}
