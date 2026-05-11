import type { CustomerDirectoryMember, MemberSimpleDirectoryMember, SalesMember } from '../../../types';

/** Minimal `SalesMember` for list/drawer display from directory endpoints (avoids full `/members` payload). */
export function directoryMemberToSalesMemberStub(
    m: CustomerDirectoryMember | MemberSimpleDirectoryMember
): SalesMember {
    const teamName =
        'teamName' in m && m.teamName != null
            ? m.teamName
            : 'team' in m && (m as MemberSimpleDirectoryMember).team != null
                ? (m as MemberSimpleDirectoryMember).team ?? undefined
                : undefined;
    return {
        id: String(m.id),
        name: m.name,
        email: '',
        role: '',
        avatarUrl: m.avatarUrl ?? undefined,
        title: 'title' in m ? (m.title ?? undefined) : undefined,
        teamName: teamName ?? undefined,
        activeClients: 0,
        totalRevenue: 0
    } as SalesMember;
}
