name: Bug Report
description: Report a bug or unexpected behavior in Sentinel X
title: "[Bug]: "
labels: ["bug"]
body:
  - type: markdown
    attributes:
      value: |
        Thanks for reporting an issue! Please use **synthetic data only**—never include real AWS keys, tokens, or sensitive logs.
  - type: textarea
    id: description
    attributes:
      label: What happened?
      description: A clear summary of the bug.
    validations:
      required: true
  - type: textarea
    id: steps
    attributes:
      label: Steps to reproduce
      placeholder: |
        1. Start local server with `npm run dev`
        2. Run scenario ...
        3. Navigate to ...
    validations:
      required: true
  - type: textarea
    id: expected
    attributes:
      label: Expected behavior
    validations:
      required: true
  - type: input
    id: environment
    attributes:
      label: Environment
      placeholder: "e.g., Node v22.24.0, OS, browser, local_synthetic mode"
  - type: textarea
    id: logs
    attributes:
      label: Relevant logs or screenshots
      description: Paste sanitized console/API error output (redact any tokens).
