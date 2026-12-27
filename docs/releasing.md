# Releasing

For the maintainer.

## One-time setup

1. Protect your GitHub login with a passkey or a hardware key. Whoever controls it can change every setting below and approve a release.
2. In GitHub's settings, protect `main` and the `v*` tags, and let the `release` environment accept only `v*` tags, with yourself as the reviewer. The rule for `main` names the jobs of `ci.yml`, so change both together.
3. Create a key at <https://addons.mozilla.org/developers/addon/api/key/> and store it in the environment:

       gh secret set AMO_JWT_ISSUER --env release
       gh secret set AMO_JWT_SECRET --env release

For daily work and for AI agents, use a fine-grained token limited to this repository, without the Administration, Environments, Secrets and Deployments permissions. A full `gh` login can approve a release by itself, so the approval protects nothing from whoever holds it.

The Mozilla key does not expire. Replace it once a year: "Revoke and regenerate" on the page above, then store it again.

## Making a release

1. In a pull request, raise `version` in `package.json`, unless that version was never released. Numbers only. Mozilla accepts each version once, also one that was uploaded by hand. Say what is new in [store-listing.md](store-listing.md).
2. Try the CI build by hand, see the checklist below.
3. After the merge, tag the commit:

       git switch main && git pull
       git tag -a v0.1.1 -m v0.1.1
       git push origin v0.1.1

4. Look at the changes in `pnpm-lock.yaml` since the last release. Build tools can change what is built.
5. When `build` and `attest` are green, open the run and approve `release`. Never approve a run that you did not start. This sends the version to Mozilla's store, with the texts and pictures of [store-listing.md](store-listing.md). The Chrome ZIP and the source ZIP appear in a GitHub release.
6. Mozilla mails when the version is in the store. It says this takes up to 24 hours, or longer when a person reviews it. Installed copies then update themselves.

## Manual checklist

- Chrome, Firefox, and Firefox for Android on a phone.
- A few real websites. CI does not visit them, because many block it.
- A private window, and a Firefox container.
- Together with uBlock Origin, uBlock Origin Lite, ClearURLs, Consent-O-Matic and Cookie AutoDelete.

## When something goes wrong

- **Submitting failed:** look in the [developer hub](https://addons.mozilla.org/developers/addons) first. If the version is there, do not re-run. Add the source ZIP to it there, and make the GitHub release by hand from the `release-build` files of the run, without the Firefox ZIP: `gh release create v1.0.0 <files> --verify-tag`. If the version is not there, re-run the job. Mozilla sometimes blocks the address of a GitHub machine, and a re-run gets another one.
- **The privacy policy, the icon or the pictures are missing in the store:** that step can fail by itself. Add them by hand, or wait for the next release.
- **The Mozilla key may have leaked:** revoke it on the page above and look for versions you did not submit.
- **A security update fails to install:** pnpm refuses versions younger than 7 days. Add it to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` in the same pull request.
