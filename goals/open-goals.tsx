// The one board and its page, the Goals app: opened from the app switcher, a card in a chat, and the notifications.
import { Container, Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useMessages, useThing, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { BOARD_READ, BoardPage } from "./board-view.tsx";
import { BoardKind } from "./contract.ts";
import { messages } from "./messages.ts";

const INFO = ["info"] as const;

/** The one board as a target seen from `workspace`; `null` for a reader who isn't let in on it. */
function useBoardTarget(workspace: WorkspaceId) {
	const listed = useThings(workspace, { kind: BoardKind });
	if (listed.kind === "unavailable" || listed.kind === "failed") return null;
	if (listed.kind !== "ready") return undefined;
	const thing = listed.rows[0] && idOf(BoardKind, listed.rows[0]);
	return thing === undefined ? null : ({ kind: "thing", workspace, thing } as const);
}

/** The one board, in Pi by its id: `PI_WORKSPACE` only stands for it where a workspace is held. */
export function usePiBoard() {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const info = pi.kind === "ready" ? pi.held.data.info : undefined;
	const workspace = info?.present ? info.workspace : undefined;
	const target = useBoardTarget(PI_WORKSPACE);
	if (target === null) return null;
	return target === undefined || workspace === undefined ? undefined : { ...target, workspace };
}

/** The Goals app: the board's page. The board has no view of its own, or the coding app would list it in its sidebar. */
export function GoalsAppView() {
	const { t } = useMessages(messages);
	const target = usePiBoard();
	const hold = useThing(BoardKind, target?.workspace ?? PI_WORKSPACE, target?.thing, BOARD_READ);
	if (target === null || hold.kind === "unavailable")
		return (
			<Container>
				<Text>{t("unavailable")}</Text>
			</Container>
		);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready" || target === undefined) return null;
	return <BoardPage held={hold.held} target={target} />;
}
