// The Goals app's shared parts: a form of short fields, and a press that opens one.
import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import { type Action, AddIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId, useState } from "react";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";

/** A field of a form: its label (hidden when `only`: the form's press names it) and what it takes. */
export type Field = {
	readonly name: string;
	readonly label: string;
	readonly start?: string;
	readonly type?: "text" | "number" | "date";
};

type FormProps = {
	readonly fields: readonly Field[];
	readonly submit: string;
	readonly pending: boolean;
	/** Saves the values by name; whether it was taken (then the form closes). */
	readonly onSave: (values: Readonly<Record<string, string>>) => Promise<boolean>;
	readonly onClose: () => void;
	readonly children?: ReactNode;
};

export function Form({ fields, submit, pending, onSave, onClose, children }: FormProps) {
	const { t } = useMessages(messages);
	const id = useId();
	const [values, setValues] = useState<Readonly<Record<string, string>>>(() =>
		Object.fromEntries(fields.map(({ name, start }) => [name, start ?? ""])),
	);
	const complete = fields.every(({ name }) => values[name]?.trim());
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				if (complete && (await onSave(values))) onClose();
			}}
		>
			<Stack gap="small" align="stretch">
				{fields.map(({ name, label, type = "text" }, index) => (
					<Stack key={name} gap="xxSmall" align="stretch">
						<label htmlFor={`${id}-${name}`}>{label}</label>
						<Input
							id={`${id}-${name}`}
							value={values[name] ?? ""}
							maxLength={200}
							inputMode={type === "number" ? "numeric" : undefined}
							// Elanor's Input has no date type; the phone's own date picker is the best there is.
							render={type === "date" ? <input type="date" /> : undefined}
							autoFocus={index === 0}
							onChange={(event) => {
								const { value } = event.currentTarget;
								setValues((now) => ({ ...now, [name]: value }));
							}}
						/>
					</Stack>
				))}
				<Stack direction="row" gap="small" wrap="wrap">
					<Button type="submit" hierarchy="primary" pending={pending} disabled={!complete}>
						{submit}
					</Button>
					<Button hierarchy="tertiary" onClick={onClose}>
						{t("cancel")}
					</Button>
					{children}
				</Stack>
			</Stack>
		</form>
	);
}

/** A press that opens a form in its place. */
export function AddForm({ label, ...form }: Omit<FormProps, "submit" | "onClose"> & { readonly label: string }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	if (open) return <Form {...form} submit={t("add")} onClose={() => setOpen(false)} />;
	return (
		<div>
			<Button hierarchy="tertiary" iconStart={<AddIcon />} onClick={() => setOpen(true)}>
				{label}
			</Button>
		</div>
	);
}

export const Hint = ({ children }: { readonly children: ReactNode }) => <Text className={styles.hint}>{children}</Text>;

/** Runs a change and answers whether it was taken, for a form to close on. */
export const taken = async (action: Action, call: Parameters<Action["run"]>[0]): Promise<boolean> =>
	(await action.run(call)).kind === "done";
