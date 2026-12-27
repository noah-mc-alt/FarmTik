# Contributing to FarmTik

Thanks for your interest in FarmTik!

FarmTik is an early-stage project. The architecture and gameplay are still evolving, so please open an issue before starting a large change.

## Reporting bugs

Please include:

- Your operating system and Node.js version.
- The steps needed to reproduce the issue.
- What you expected to happen.
- What actually happened.
- Relevant console output or screenshots, with private information removed.

## Suggesting features

Describe the problem or use case first, then explain the proposed behaviour. Smaller, focused suggestions are easier to review.

## Pull requests

1. Open an issue or discussion for substantial changes.
2. Keep each pull request focused on one topic.
3. Follow the existing TypeScript style and module boundaries in [ARCHITECTURE.md](ARCHITECTURE.md).
4. Run the relevant checks before submitting:

   ```bash
   npx tsc --noEmit
   npm test
   npm run build
   ```

5. Include a clear summary and testing notes in the pull request.

## Project scope

Please do not describe planned integrations as working services. For example, the TikTok LIVE bridge must remain labelled disconnected until a real endpoint has been configured and tested.
