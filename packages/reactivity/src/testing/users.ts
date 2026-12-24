import User from '@aerogel/reactivity/testing/stubs/models/User';

export async function createUsers(ages: Record<string, number>): Promise<User[]> {
    const users: User[] = [];

    for (const [name, age] of Object.entries(ages)) {
        users.push(await User.create({ name, age }));
    }

    return users;
}
