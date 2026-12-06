import type { PublisherInfo } from "../schema.js";
import type { SlidePublisher } from "./types.js";

export class PublisherRegistry {
  private readonly adapters: SlidePublisher[];

  constructor(adapters: SlidePublisher[]) {
    this.adapters = adapters;
  }

  async probeAll(): Promise<PublisherInfo[]> {
    return Promise.all(this.adapters.map((a) => a.probe()));
  }

  /**
   * Resolves a publisher adapter by ID, or picks the best available default
   * (first available remote publisher, gracefully falling back to local export).
   */
  async resolve(requestedId?: string): Promise<{ adapter: SlidePublisher; info: PublisherInfo }> {
    const probed = await Promise.all(
      this.adapters.map(async (adapter) => ({ adapter, info: await adapter.probe() })),
    );

    if (requestedId) {
      const match = probed.find((p) => p.adapter.id === requestedId);
      if (!match) {
        const known = probed.map((p) => p.adapter.id).join(", ");
        throw new Error(`Unknown publisher "${requestedId}". Registered publishers: ${known}.`);
      }
      if (!match.info.available) {
        throw new Error(
          `Publisher "${requestedId}" is not available: ${match.info.reason || "not configured"}.`,
        );
      }
      return match;
    }

    const firstRemote = probed.find((p) => p.info.kind === "remote" && p.info.available);
    if (firstRemote) return firstRemote;

    const firstLocal = probed.find((p) => p.info.available);
    if (firstLocal) return firstLocal;

    throw new Error("No slide publisher adapters are available.");
  }
}
