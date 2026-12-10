/*
 * Extra actions for the selection card. A page area that can do something with the
 * current selection (underline it in a paper, say) registers a provider; the translate
 * card shows what the providers offer, so two pop-ups never stack over one selection.
 */

export interface SelectionAction {
  key: string;
  label: string;
  kind: 'underline' | 'erase';
  run: () => void;
}

type Provider = () => SelectionAction | null;
const providers = new Set<Provider>();

export function addSelectionAction(p: Provider) {
  providers.add(p);
  return () => {
    providers.delete(p);
  };
}

export function selectionActions(): SelectionAction[] {
  return [...providers].map((p) => p()).filter((a): a is SelectionAction => Boolean(a));
}
