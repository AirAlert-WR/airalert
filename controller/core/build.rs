//! Rust type-sync (no_std). Compiles the shared controller JSON schema into Rust
//! wire models with typify, then rewrites them to be `no_std`:
//!
//!   * drops typify's empty root wrapper and the unused `error` module (both pull
//!     `serde_json`/`std`),
//!   * rewrites `::std::` paths to `::alloc::` / `::core::`.
//!
//! The schema is the same language-neutral artifact the Python/Rust cloud and
//! the (former) Pydantic models came from — one source of truth for every target.
use std::{env, fs, path::Path};

use quote::ToTokens;
use typify::{TypeSpace, TypeSpaceSettings};

const SCHEMA: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../shared/schema/airalert.controller.schema.json"
);
const ROOT_WRAPPER: &str = "AirAlertControllerModels";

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
        .expect("typify failed on the controller schema");

    let mut file: syn::File =
        syn::parse2(type_space.to_stream()).expect("typify produced invalid Rust");
    file.items.retain(|item| {
        // Drop the empty root wrapper (and its impls) — it references serde_json.
        if item.to_token_stream().to_string().contains(ROOT_WRAPPER) {
            return false;
        }
        // Drop typify's unused error module (references std).
        if let syn::Item::Mod(m) = item {
            if m.ident == "error" {
                return false;
            }
        }
        true
    });

    let mut rendered = prettyplease::unparse(&file);
    for (from, to) in [
        ("::std::string::String", "::alloc::string::String"),
        ("::std::option::Option", "::core::option::Option"),
        ("::std::boxed::Box", "::alloc::boxed::Box"),
        ("::std::vec::Vec", "::alloc::vec::Vec"),
        ("::std::error::Error", "::core::error::Error"),
        ("::std::borrow::Cow", "::alloc::borrow::Cow"),
        ("::std::fmt", "::core::fmt"),
        ("::std::convert", "::core::convert"),
        ("::std::ops", "::core::ops"),
    ] {
        rendered = rendered.replace(from, to);
    }

    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("models.rs");
    fs::write(&out, rendered).expect("write generated models.rs");
}
