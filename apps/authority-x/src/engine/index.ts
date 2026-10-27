import { resolveEntities } from "./entities";
import { parseCommand } from "./parser";
import { rankSuggestions } from "./rank";
import type { ResolvedEntity, SuggestResult } from "./types";

export type { SuggestResult, ScoredSuggestion, ParsedCommand } from "./types";
export { parseCommand, formatMoneyTnd } from "./parser";
export { listHistory, pushHistory, clearHistory } from "./history";
export { entityKindLabel } from "./entities";

export function suggest(query: string): SuggestResult {
  const parsed = parseCommand(query);
  const entities = resolveEntities(parsed.personToken);
  const ambiguous = entities.length > 1;
  const suggestions = ambiguous ? [] : rankSuggestions({ parsed, entities });

  return { parsed, entities, ambiguous, suggestions };
}

/** When several Ahmeds — UI picks one then re-ranks */
export function suggestWithEntity(
  query: string,
  entity: ResolvedEntity,
): SuggestResult {
  const parsed = parseCommand(query);
  const entities = [entity];
  return {
    parsed,
    entities,
    ambiguous: false,
    suggestions: rankSuggestions({ parsed, entities }),
  };
}
