package com.example.board.service;

import com.example.board.domain.Attachment;
import com.example.board.domain.Board;
import com.example.board.dto.*;
import com.example.board.exception.BoardNotFoundException;
import com.example.board.exception.UnauthorizedAccessException;
import com.example.board.mapper.AttachmentMapper;
import com.example.board.mapper.BoardMapper;
import com.example.board.mapper.CommentMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class BoardService {
    private final BoardMapper boardMapper;
    private final CommentMapper commentMapper;
    private final FileStore fileStore;
    private final AttachmentMapper attachmentMapper;

    /**
     * 목록 조회 (검색 + 페이징)
     *
     * @param keyword 검색어 (null이면 전체 조회)
     * @param page    1부터 시작하는 페이지 번호
     * @param size    페이지당 개수
     */

    public PageResponse<BoardResponse> getBoards(String keyword, int page, int size) {
        int offset = (page - 1) * size;
        //검색어, 페이지에 맞는 게시글 리스트
        List<Board> boards = boardMapper.findAll(keyword, offset, size);
        long totalElements = boardMapper.countAll(keyword);
        //보드 리스트를 => 보드리스펀스 리스트로 변환
        List<BoardResponse> content = boards.stream()//스트림으로 변경
                .map(b -> BoardResponse.from(b))//board => boardResponse 객체로 변경
                .toList();// 리스트로 변경
        // 최종적으로 검색과 페이지, 게시글이 포함된 객체로 반환
        return PageResponse.of(content, page, size, totalElements);
    }

    @Transactional
    public BoardResponse getBoard(Long id) {
        Board board = boardMapper.findById(id);
        if (board == null) {
            //게시글을 못찾았을 경우 예외처리
            throw new BoardNotFoundException(id);
        }
        boardMapper.increaseViewCount(id); //DB에 조회수 1증가
        board.setViewCount(board.getViewCount() + 1); // 응답에도 반영
        // 게시글에 작성된 댓글 목록 조회
        List<CommentResponse> commentResponses = commentMapper.findByBoardId(id).stream()
                .map(CommentResponse::from)
                .toList();

        // 게시글에 첨부된 파일 목록 조회
        List<AttachmentResponse> attachmentResponses = attachmentMapper.findByBoardId(id).stream()
                .map(AttachmentResponse::from)
                .toList();

        return BoardResponse.from(boardMapper.findById(id), null, attachmentResponses);
    }

    // 새 게시글 작성
    @Transactional(rollbackFor = Exception.class)
    public BoardResponse createBoard(BoardCreateRequest request, String writer ,List<MultipartFile> files) throws IOException {
        Board board = Board.builder()
                .title(request.getTitle())
                .content(request.getContent())
                .writer(writer)
                .build();
        boardMapper.insert(board); // DB 저장 후 생성된 PK가 board.id에 채워짐

        List<AttachmentResponse> attachmentResponses = new ArrayList<>();
        if (files != null && !files.isEmpty()) {
            List<Attachment> attachments = fileStore.storeFiles(files);
            for (Attachment attachment : attachments) {
                attachment.setBoardId(board.getId()); // 영속화된 게시글 고유 ID 매핑
                attachmentMapper.insert(attachment); // DB에 첨부파일 정보 삽입
                attachmentResponses.add(AttachmentResponse.from(attachment));
            }
        }
        return BoardResponse.from(board, null, attachmentResponses);
    }

    //게시글 업데이트
    @Transactional
    public BoardResponse updateBoard(Long id, BoardUpdateRequest request, String currentNickname) {
        Board board = boardMapper.findById(id);
        if (board == null) {
            throw new BoardNotFoundException(id);
        }
        if (!board.getWriter().equals(currentNickname)) {
            throw new UnauthorizedAccessException("게시글을 수정할 권한이 없습니다.");
        }
        //보드객체에 업데이트 할 제목과 내용을 수정
        board.setTitle(request.getTitle());
        board.setContent(request.getContent());
        boardMapper.update(board); //DB에 업데이트
        //업데이트 된 게시글을 다시 조회해서 반환
        return BoardResponse.from(boardMapper.findById(id));
    }


    //게시글 삭제
    @Transactional
    public void deleteBoard(Long id, String currentNickname) {
        Board board = boardMapper.findById(id);
        if (board == null) {
            throw new BoardNotFoundException(id);
        }
        if (!board.getWriter().equals(currentNickname)) {
            throw new UnauthorizedAccessException("게시글을 삭제할 권한이 없습니다.");
        }
        boardMapper.deleteById(id);
    }

}

