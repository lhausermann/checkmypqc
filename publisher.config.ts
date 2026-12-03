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
    /** "link": open the hosted form in a new tab (no third-party code). "embed": load HubSpot on the website only, after a click. */
    mode: "link" | "embed";
    url: string;
    hubspotPortalId: string;
    hubspotFormId: string;
    hubspotRegion: string;
  };
}

export const publisher: PublisherConfig = {
  name: "",
  url: "",
  contactEmail: "",
  siteUrl: "",
  sourceUrl: "",
  releasesUrl: "",
  contact: {
    mode: "link",
    url: "",
    hubspotPortalId: "",
    hubspotFormId: "",
    hubspotRegion: "eu1",
  },
};
