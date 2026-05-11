# Product Roadmap API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/product-roadmaps`

## AI Enabled Skills

- `product_roadmap.create_feature`
- `product_roadmap.create_prd`
- `product_roadmap.create_requirement`
- `product_roadmap.create_roadmap`
- `product_roadmap.get_prd`
- `product_roadmap.get_requirement`
- `product_roadmap.get_roadmap`
- `product_roadmap.list_features`
- `product_roadmap.list_prds`
- `product_roadmap.list_requirements`
- `product_roadmap.list_roadmaps`
- `product_roadmap.update_prd`
- `product_roadmap.update_requirement`
- `product_roadmap.update_feature`
- `product_roadmap.update_roadmap`

## Planning Guidance

- List roadmaps, then get_roadmap or list_features for the selected roadmapId.
- For feature changes, use create_feature with roadmapId or update_feature with featureId.
- For product requirement changes, list_requirements first, then get_requirement/update_requirement.
- For PRD changes, use list_prds/get_prd first to locate target PRD, then create_prd/update_prd.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
