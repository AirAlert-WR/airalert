//! Rust type-sync: compile the shared controller JSON schema into Rust models
//! with typify. The schema is the same language-neutral artifact the Python
//! controller consumes (emitted by `deno task gen:types`), so all controllers
//! share one source of truth. Output lands in $OUT_DIR/models.rs (included by
//! src/models.rs) — nothing generated is committed.

use std::{env, fs, path::Path};
use typify::{TypeSpace, TypeSpaceSettings};

const SCHEMA: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../../shared/schema/airalert.controller.schema.json"
);

fn main() {
    println!("cargo:rerun-if-changed={SCHEMA}");

    let content = fs::read_to_string(SCHEMA)
        .unwrap_or_else(|e| panic!("cannot read {SCHEMA}: {e} (run `deno task gen:types`)"));
    let schema: schemars::schema::RootSchema =
        serde_json::from_str(&content).expect("controller schema is not valid JSON Schema");

    let mut type_space = TypeSpace::new(
        TypeSpaceSettings::default()
            .with_derive("Clone".to_string())
            .with_derive("PartialEq".to_string()),
    );
    type_space
        .add_root_schema(schema)
        .expect("typify failed to process the controller schema");

    let file: syn::File =
        syn::parse2(type_space.to_stream()).expect("typify produced invalid Rust");
    let rendered = prettyplease::unparse(&file);

    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("models.rs");
    fs::write(&out, rendered).expect("write generated models.rs");
}
