import type { DeckRecord, PublicationRecord, PublisherInfo } from "../schema.js";

export interface PublishOptions {
  slug?: string;
  visibility?: "unlisted" | "published";
  forceNew?: boolean;
  outputPath?: string;
}

export interface SlidePublisher {
  readonly id: string;
  readonly name: string;
  readonly kind: "remote" | "local";
  probe(): Promise<PublisherInfo>;
  publish(
    deck: DeckRecord,
    standaloneHtml: string,
    existing?: PublicationRecord,
    options?: PublishOptions,
  ): Promise<PublicationRecord>;
}
