 
import {
  Announcement
} from '../../../../types';
export function mixinAnnouncementsForum<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Announcements
    async getAnnouncements(): Promise<Announcement[]> {
      return this.request('/announcements');
    }

    async getActiveAnnouncements(): Promise<Announcement[]> {
      return this.request('/announcements/active');
    }

    async getAnnouncementById(id: string): Promise<Announcement> {
      return this.request(`/announcements/${id}`);
    }

    async createAnnouncement(data: Partial<Announcement>): Promise<Announcement> {
      return this.request('/announcements', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateAnnouncement(id: string, data: Partial<Announcement>): Promise<Announcement> {
      return this.request(`/announcements/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteAnnouncement(id: string): Promise<void> {
      return this.request(`/announcements/${id}`, {
        method: 'DELETE'
      });
    }
  };
}
