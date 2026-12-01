import { CC0Mesh } from '../geometry/CC0Mesh'

const modelUrl = '/models/cc0/room-divider.glb'

export default function RoomDivider() { return <CC0Mesh url={modelUrl} maxSize={2.9} rotation={[0,-0.24,0]} position={[0,-0.12,0]} /> }
