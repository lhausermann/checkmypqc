// Central publisher identity (PRD §12). Leave fields empty rather than inventing values:
// the footer hides "An initiative by …" until `name` is set. Never add tracking parameters.
export interface PublisherConfig {
  name: string;
  url: string;
  contactEmail: string;
  /** Public website that hosts install instructions and the contact page (used by the app). */
  siteUrl: string;
  sourceUrl: string;
  releasesUrl: string;
  contact: {
    /** "link": open the hosted form in a new tab (no third-party code). "embed": load HubSpot on the website only, when the Contact or Get updates page opens. */
    mode: "link" | "embed";
    url: string;
    hubspotPortalId: string;
    hubspotFormId: string;
    hubspotRegion: string;
  };
  /** "Get updates" sign-up: a second HubSpot form on the same portal as `contact`. Empty shows a placeholder. */
  updates: {
    hubspotFormId: string;
  };
  /** Website visit statistics (Matomo). Empty `matomoUrl` turns analytics off. Never loaded in the private app. */
  analytics: {
    matomoUrl: string;
    matomoScript: string;
    matomoSiteId: string;
  };
}

export const publisher: PublisherConfig = {
  name: "CyGO Entrepreneurs",
  url: "https://cygo-entrepreneurs.com",
  contactEmail: "contact@cygo-entrepreneurs.com",
  siteUrl: "https://checkmypqc.com",
  sourceUrl: "https://github.com/lhausermann/checkmypqc",
  releasesUrl: "https://github.com/lhausermann/checkmypqc/releases",
  contact: {
    mode: "embed",
    url: "",
    hubspotPortalId: "142773677",
    hubspotFormId: "2b3448d5-5d8f-4719-942f-fb1e501fae94",
    hubspotRegion: "eu1",
  },
  // Same form as contact: one sign-up for "get updates" and "get advice".
  updates: {
    hubspotFormId: "2b3448d5-5d8f-4719-942f-fb1e501fae94",
  },
  analytics: {
    matomoUrl: "https://cygoentrepreneurs.matomo.cloud/",
    matomoScript: "https://cdn.matomo.cloud/cygoentrepreneurs.matomo.cloud/matomo.js",
    matomoSiteId: "5",
  },
};
