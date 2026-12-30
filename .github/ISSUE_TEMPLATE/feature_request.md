name: Feature Request
description: Propose a new detection rule, UI workflow, or AWS integration for Sentinel X
title: "[Feature]: "
labels: ["enhancement"]
body:
  - type: textarea
    id: problem
    attributes:
      label: Problem or motivation
      description: What gap or workflow friction does this address?
    validations:
      required: true
  - type: textarea
    id: proposal
    attributes:
      label: Proposed solution
      description: Describe the expected behavior and scope (note whether local synthetic or AWS blueprint).
    validations:
      required: true
  - type: dropdown
    id: area
    attributes:
      label: Area
      options:
        - Identity DNA Engine
        - Permission Drift Engine
        - Honey Identity Deception
        - ShadowTrace Attack Graph
        - Explainable Risk Engine
        - Safe Response Engine
        - Frontend UI/UX
        - API / Backend
        - AWS Blueprint / Documentation
  - type: textarea
    id: security
    attributes:
      label: Security & safety considerations
      placeholder: "Confirm no live AWS mutations or privileged decoys are introduced."
