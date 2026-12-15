"""`lamp draft`: draft curated content with OpenAI, written to Postgres as status `draft`.

It chooses references only, from Holy Algorithm candidates, and never writes verse text.
It costs money and isn't deterministic, so `lamp all` never runs it. Only this package
(and later `lamp embed`) imports the `openai` SDK. See "Moments Content and Packs" in
context/architecture.md.
"""
