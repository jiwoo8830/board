package com.example.board.dto;

import com.example.board.domain.Board;
import lombok.Builder;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@Builder
public class BoardResponse {

    private Long id;
    private String title;
    private String content;
    private String writer;
    private int viewCount;
    private List<CommentResponse> comments;
    private List<AttachmentResponse> attachments;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    //스태틱 from 메소드 : 보드객체 값을 복제
    public static BoardResponse from(Board board) {
        return BoardResponse.builder()
                .id(board.getId())
                .title(board.getTitle())
                .content(board.getContent())
                .writer(board.getWriter())
                .viewCount(board.getViewCount())
                .createdAt(board.getCreatedAt())
                .updatedAt(board.getUpdatedAt())
                .build();
    }

    //스태틱 from 메소드 댓글 추가됨.
    public static BoardResponse from(Board board, List<CommentResponse> comments) {
        return BoardResponse.builder()
                .id(board.getId())
                .title(board.getTitle())
                .content(board.getContent())
                .writer(board.getWriter())
                .viewCount(board.getViewCount())
                .comments(comments) // 댓글 목록 바인딩
                .createdAt(board.getCreatedAt())
                .updatedAt(board.getUpdatedAt())
                .build();
    }

    // 첨푸파일 리스트 추가
    public static BoardResponse from(Board board, List<CommentResponse> comments, List<AttachmentResponse> attachments) {
        return BoardResponse.builder()
                .id(board.getId())
                .title(board.getTitle())
                .content(board.getContent())
                .writer(board.getWriter())
                .viewCount(board.getViewCount())
                .comments(comments) // 댓글 목록 바인딩
                .attachments(attachments) // 첨부파일 목록 바인딩
                .createdAt(board.getCreatedAt())
                .updatedAt(board.getUpdatedAt())
                .build();
    }
}
