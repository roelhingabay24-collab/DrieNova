# Username-based member setup

1. Add username provisioning and a service-only credential lookup to the existing invitation schema. Preserve role checks, uniqueness, revocation, and legacy setup links. Verify pending setups have no Auth account and that an ordinary signup cannot claim the internal namespace.
2. Let the existing activation function validate the temporary credential from Sign in. Create the Auth account only after the recipient supplies a different password. Verify the Edge Function types and the browser request sequence.
3. Use the existing invitation dialog and login shell for the username and first-use password forms. Keep existing email sign-in and invitation flows. Capture desktop and mobile before and after.
4. Verify locally and prepare the database and function deployment in order before releasing the web build.
