# CHOLVO Merchant

Merchant order management and store operations app.

## Status

This is the initial Flutter migration scaffold only. It is not a production replacement yet.

## Application identifier

`app.cholvo.merchant`

## Local development

Install Flutter SDK, then run:

```bash
flutter pub get
flutter analyze
flutter test
flutter run
```

## Migration rules

- Keep the existing React/Capacitor app operational during migration.
- Do not connect production Firebase credentials or deploy from this scaffold.
- Reuse the existing backend API contracts; do not introduce direct client-side writes to protected business data.
- Port one feature at a time and verify parity before switching users.
