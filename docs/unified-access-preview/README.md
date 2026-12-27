# Hosted unified access preview

Captured from the isolated sample Cloudflare deployment. All people and event data shown are synthetic.

| Sign In in light mode | Sign In in dark mode |
| --- | --- |
| ![Light Sign In](rep-entry-375-light.png) | ![Dark Sign In](rep-entry-375-dark.png) |

| Create Account | Brand Access Requests |
| --- | --- |
| ![Create Account](create-account-375.png) | ![Brand requests](admin-access-requests-375.png) |

Hosted verification exercised account request, approval with event selection, native activation and password sign in, both session boundaries, assigned event isolation, named sales, old root QR navigation, new /survey links and feedback presentation. The new demo event contains 16 sample guests and 10 sample cocktails worth $132 at the configured event prices. Two additional sample requests remain pending for review.

Widths 375, 430 and 1440 were checked in light and dark mode. No horizontal overflow or page errors were observed. See [verification results](verification.json).

Production has not received this application or migration 0010. The PR remains a draft, and the [release gate](../unified-access.md#release-gate-migration-before-merge) requires successful production migration before merge.
